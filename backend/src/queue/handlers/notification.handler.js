const nodemailer = require('nodemailer');
require('dotenv').config();

function shouldSimulateFailure(email, attemptNumber) {
    if (email.includes('test-fail-always')) return true;
    if (email.includes('test-fail') && attemptNumber < 3) return true;
    return false;
}

const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: process.env.SMTP_PORT,
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
    },

    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000
});

const pool = require("../../config/db");

async function processNotificationJob(jobId) {
    const client = await pool.connect();

    try {

        const claimResult = await client.query(
            `UPDATE jobs
             SET status = 'PROCESSING', updated_at = NOW()
             WHERE id = $1 AND status IN ('PENDING', 'RETRYING')
             RETURNING *`,
            [jobId]
        );

        if (claimResult.rows.length === 0) {
            console.log(`Job ${jobId} was not claimable — already terminal or in-flight, skipping`);
            return;
        }

        const job = claimResult.rows[0];
        const { to, subject, body } = job.payload;
        const newAttemptCount = job.attempt_count + 1;

        const shouldFail = shouldSimulateFailure(to, newAttemptCount);

        if (shouldFail) {
            throw new Error(`Simulated failure for ${to} (attempt ${newAttemptCount})`);
        }

        const attachmentsResult = await client.query(
            'SELECT file_path, file_name, cid FROM campaign_attachments WHERE campaign_id = $1',
            [job.campaign_id]
        );

        const mailOptions = {
            from: process.env.SMTP_USER,
            to,
            subject,
            html: body
        };

        if (attachmentsResult.rows.length > 0) {
            mailOptions.attachments = attachmentsResult.rows.map(att => ({
                filename: att.file_name,
                path: att.file_path,
                cid: att.cid
            }));
        }

        await transporter.sendMail(mailOptions);

        await client.query(
            `UPDATE jobs 
            SET status = 'COMPLETED', attempt_count = $1, completed_at = NOW(), updated_at = NOW()
            WHERE id = $2`,
            [newAttemptCount, jobId]
        );

        await client.query(
            `INSERT INTO job_attempts (job_id, attempt_number, status)
            VALUES ($1, $2, 'SUCCESS')`,
            [jobId, newAttemptCount]
        );

        console.log(`Job ${jobId} completed — email sent to ${to}`);

    } catch (err) {
        console.error(`Job ${jobId} failed:`, err.message);

        const jobResult = await client.query('SELECT * FROM jobs WHERE id = $1', [jobId]);
        const job = jobResult.rows[0];
        const newAttemptCount = job.attempt_count + 1;

        await client.query(
            `INSERT INTO job_attempts (job_id, attempt_number, status, error_message)
            VALUES ($1, $2, 'FAILURE', $3)`,
            [jobId, newAttemptCount, err.message]
        );

        if (newAttemptCount >= job.max_attempts) {
            await client.query(
                `UPDATE jobs 
                SET status = 'DEAD_LETTERED', attempt_count = $1, last_error = $2, updated_at = NOW()
                WHERE id = $3`,
                [newAttemptCount, err.message, jobId]
            );
            console.log(`Job ${jobId} dead-lettered after ${newAttemptCount} attempts`);
        } else {
            const backoffMinutes = { 1: 1, 2: 5, 3: 30 };
            const delayMinutes = backoffMinutes[newAttemptCount] || 30;

            await client.query(
                `UPDATE jobs 
                SET status = 'RETRYING', attempt_count = $1, last_error = $2, 
                scheduled_for = NOW() + INTERVAL '${delayMinutes} minutes', updated_at = NOW()
                WHERE id = $3`,
                [newAttemptCount, err.message, jobId]
            );
            console.log(`Job ${jobId} will retry in ${delayMinutes} minute(s)`);
        }

    } finally {
        client.release();
    }
}

module.exports = { processNotificationJob };