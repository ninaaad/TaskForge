const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const authMiddleware = require('../middleware/authMiddleware');
const jobQueue = require('../queue/queue');
const { withTimeout } = require('../utils/withTimeout');
const multer = require('multer');
const xlsx = require('xlsx');
const path = require('path');
const fs = require('fs');
 
const upload = multer({ dest: 'uploads/' });
 
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ATTACHMENTS_BUCKET = process.env.SUPABASE_ATTACHMENTS_BUCKET || 'campaign-attachments';
 
// multer saves the file to THIS service's local disk, which the worker (a
// separate Render service with its own disk) can never read. Uploading it to
// Supabase Storage instead gives both services a shared, durable location —
// nodemailer can attach directly from the resulting URL, so the worker's
// notification handler doesn't need to change at all.
async function uploadAttachmentToSupabase(campaignId, file) {
    const fileBuffer = fs.readFileSync(file.path);
    const storagePath = `${campaignId}/${Date.now()}-${file.originalname}`;
 
    const uploadRes = await fetch(
        `${SUPABASE_URL}/storage/v1/object/${ATTACHMENTS_BUCKET}/${storagePath}`,
        {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
                'Content-Type': file.mimetype || 'application/octet-stream'
            },
            body: fileBuffer
        }
    );
 
    if (!uploadRes.ok) {
        const errText = await uploadRes.text();
        throw new Error(`Supabase Storage upload failed: ${uploadRes.status} ${errText}`);
    }
 
    // Local temp file's only job was to get here — Render's disk is ephemeral
    // anyway, but no reason to leave it lying around either.
    fs.unlink(file.path, () => {});
 
    return `${SUPABASE_URL}/storage/v1/object/public/${ATTACHMENTS_BUCKET}/${storagePath}`;
}
 
router.post('/notification', authMiddleware, async (req, res) => {
    const { to, subject, body } = req.body;
    const user_id = req.user.sub;
 
    if (!to || !subject || !body) {
        return res.status(400).json({
            success: false,
            message: 'to, subject, and body are required'
        });
    }
 
    try {
        const result = await pool.query(
            `INSERT INTO jobs (user_id, job_type, payload)
        VALUES ($1, 'NOTIFICATION', $2)
        RETURNING *`,
            [user_id, JSON.stringify({ to, subject, body })]
        );
        const job = result.rows[0];
 
        // If this fails (Redis unreachable or over quota), the job stays safely
        // PENDING in Postgres — the worker's reconciliation sweep will pick it
        // up and push it again shortly. Don't let a Redis hiccup fail the request.
        try {
            await withTimeout(
                jobQueue.add('process-job', { jobId: job.id, type: job.job_type }),
                5000,
                'enqueue'
            );
        } catch (queueErr) {
            console.error(`Failed to enqueue job ${job.id} — will be picked up by reconciliation sweep:`, queueErr.message);
        }
 
        res.status(201).json({
            success: true,
            message: 'Job created and queued',
            job
        });
 
    } catch (err) {
        console.error('Job creation error:', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});
 
router.post('/webhook', authMiddleware, async (req, res) => {
    const { target_url, event_name, data } = req.body;
    const user_id = req.user.sub;
 
    if (!target_url || !event_name) {
        return res.status(400).json({
            success: false,
            message: 'target_url and event_name are required'
        });
    }
 
    try {
        const result = await pool.query(
            `INSERT INTO jobs (user_id, job_type, payload)
       VALUES ($1, 'WEBHOOK_DELIVERY', $2)
       RETURNING *`,
            [user_id, JSON.stringify({ target_url, event_name, data })]
        );
        const job = result.rows[0];
 
        try {
            await withTimeout(
                jobQueue.add('process-job', { jobId: job.id, type: job.job_type }),
                5000,
                'enqueue'
            );
        } catch (queueErr) {
            console.error(`Failed to enqueue job ${job.id} — will be picked up by reconciliation sweep:`, queueErr.message);
        }
 
        res.status(201).json({
            success: true,
            message: 'Webhook job created and queued',
            job
        });
 
    } catch (err) {
        console.error('Webhook job creation error:', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});
 
router.post('/report', authMiddleware, async (req, res) => {
    const { scope, time_range_hours } = req.body;
    const user_id = req.user.sub;
 
    if (!scope || !time_range_hours) {
        return res.status(400).json({
            success: false,
            message: 'scope and time_range_hours are required'
        });
    }
 
    try {
        const result = await pool.query(
            `INSERT INTO jobs (user_id, job_type, payload)
       VALUES ($1, 'REPORT_GENERATION', $2)
       RETURNING *`,
            [user_id, JSON.stringify({ scope, time_range_hours })]
        );
        const job = result.rows[0];
 
        try {
            await withTimeout(
                jobQueue.add('process-job', { jobId: job.id, type: job.job_type }),
                5000,
                'enqueue'
            );
        } catch (queueErr) {
            console.error(`Failed to enqueue job ${job.id} — will be picked up by reconciliation sweep:`, queueErr.message);
        }
 
        res.status(201).json({
            success: true,
            message: 'Report job created and queued',
            job
        });
 
    } catch (err) {
        console.error('Report job creation error:', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});
 
router.post('/notification/campaign',
    authMiddleware,
    upload.fields([
        { name: 'recipients_file', maxCount: 1 },
        { name: 'attachments', maxCount: 5 }
    ]),
    async (req, res) => {
        const { name, subject, body } = req.body;
        const user_id = req.user.sub;
        let recipients = [];
 
        // Parse recipients from manual text field (comma or newline separated)
        if (req.body.recipients_text) {
            recipients = req.body.recipients_text
                .split(/[\n,]/)
                .map(e => e.trim())
                .filter(e => e.length > 0);
        }
 
        // Parse recipients from uploaded CSV/Excel, if provided
        if (req.files?.recipients_file) {
            const filePath = req.files.recipients_file[0].path;
            const workbook = xlsx.readFile(filePath);
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const rows = xlsx.utils.sheet_to_json(sheet, { header: 1 });
 
            const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
            for (const row of rows) {
                const rowText = row.join(' ');
                const matches = rowText.match(emailRegex);
                if (matches) recipients.push(...matches);
            }
        }
 
        recipients = [...new Set(recipients)]; // remove duplicates
 
        if (recipients.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'No valid recipients found from text input or uploaded file'
            });
        }
        if (!subject || !body) {
            return res.status(400).json({
                success: false,
                message: 'subject and body are required'
            });
        }
 
        const client = await pool.connect();
 
        try {
            await client.query('BEGIN');
 
            const campaignResult = await client.query(
                `INSERT INTO campaigns (user_id, name, job_type, total_jobs)
         VALUES ($1, $2, 'NOTIFICATION', $3)
         RETURNING *`,
                [user_id, name || 'Untitled Campaign', recipients.length]
            );
            const campaign = campaignResult.rows[0];
 
            // Save attachment references, if any were uploaded
            const attachmentRefs = [];
            if (req.files?.attachments) {
                for (const file of req.files.attachments) {
                    const generatedCid = file.originalname.replace(/[^a-zA-Z0-9]/g, '');
                    const publicUrl = await uploadAttachmentToSupabase(campaign.id, file);
 
                    const attResult = await client.query(
                        `INSERT INTO campaign_attachments (campaign_id, file_path, file_name, file_size_bytes, cid)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
                        [campaign.id, publicUrl, file.originalname, file.size, generatedCid]
                    );
                    attachmentRefs.push(attResult.rows[0]);
                }
            }
 
            const createdJobs = [];
            for (const to of recipients) {
                const jobResult = await client.query(
                    `INSERT INTO jobs (user_id, job_type, payload, campaign_id)
           VALUES ($1, 'NOTIFICATION', $2, $3)
           RETURNING *`,
                    [user_id, JSON.stringify({ to, subject, body }), campaign.id]
                );
                createdJobs.push(jobResult.rows[0]);
            }
 
            await client.query('COMMIT');
 
            // Same reasoning as the single-job routes above: a Redis failure here
            // must not undo the campaign or lose a recipient. Each unqueued job
            // just stays PENDING and gets swept up by the worker's reconciliation pass.
            for (const job of createdJobs) {
                try {
                    await withTimeout(
                jobQueue.add('process-job', { jobId: job.id, type: job.job_type }),
                5000,
                'enqueue'
            );
                } catch (queueErr) {
                    console.error(`Failed to enqueue campaign job ${job.id} — will be picked up by reconciliation sweep:`, queueErr.message);
                }
            }
 
            res.status(201).json({
                success: true,
                message: `Campaign created with ${createdJobs.length} jobs queued`,
                campaign,
                attachments: attachmentRefs,
                job_count: createdJobs.length
            });
 
        } catch (err) {
            await client.query('ROLLBACK');
            console.error('Campaign creation error:', err);
            res.status(500).json({ success: false, message: 'Server error' });
 
        } finally {
            client.release();
        }
    }
);
 
router.get('/:id/status', authMiddleware, async (req, res) => {
    const { id } = req.params;
    const user_id = req.user.sub;
 
    try {
        const jobResult = await pool.query(
            'SELECT * FROM jobs WHERE id = $1 AND user_id = $2',
            [id, user_id]
        );
 
        if (jobResult.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Job not found' });
        }
 
        const attemptsResult = await pool.query(
            'SELECT * FROM job_attempts WHERE job_id = $1 ORDER BY attempt_number ASC',
            [id]
        );
 
        res.status(200).json({
            success: true,
            job: jobResult.rows[0],
            attempts: attemptsResult.rows
        });
 
    } catch (err) {
        console.error('Job status error:', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});
 
router.get('/', authMiddleware, async (req, res) => {
    const user_id = req.user.sub;
    const { job_type, hours } = req.query;
 
    let query = `SELECT * FROM jobs WHERE user_id = $1`;
    const params = [user_id];
 
    if (hours) {
        query += ` AND created_at >= NOW() - INTERVAL '${hours} hours'`;
    }
    if (job_type && job_type !== 'ALL') {
        query += ` AND job_type = $2`;
        params.push(job_type);
    }
 
    query += ` ORDER BY created_at DESC`;
 
    try {
        const result = await pool.query(query, params);
        res.status(200).json({ success: true, jobs: result.rows });
    } catch (err) {
        console.error('Job list error:', err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});
 
module.exports = router;