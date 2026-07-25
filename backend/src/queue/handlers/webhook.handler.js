const pool = require('../../config/db');

async function processWebhookJob(jobId) {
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
        const { target_url, event_name, data } = job.payload;
        const newAttemptCount = job.attempt_count + 1;

        const response = await fetch(target_url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ event: event_name, data })
        });

        if (!response.ok) {
            throw new Error(`Webhook target responded with status ${response.status}`);
        }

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

        console.log(`Job ${jobId} completed — webhook delivered to ${target_url}`);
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

module.exports = { processWebhookJob };