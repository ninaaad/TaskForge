const pool = require("../../config/db");

async function processReportJob(jobId) {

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
        const { scope, time_range_hours } = job.payload;
        const newAttemptCount = job.attempt_count + 1;

        let query = `
            SELECT 
                COUNT(*) as total_jobs,
                COUNT(*) FILTER (WHERE status = 'COMPLETED') as completed,
                COUNT(*) FILTER (WHERE status = 'DEAD_LETTERED') as dead_lettered,
                COUNT(*) FILTER (WHERE status = 'RETRYING') as retrying,
                COUNT(*) FILTER (WHERE status = 'PENDING') as pending
            FROM jobs
            WHERE user_id = $1
                AND id != $2
                AND created_at >= NOW() - INTERVAL '${time_range_hours} hours'
        `;

        const queryParams = [job.user_id, jobId];

        if (scope !== 'ALL') {
            query += ` AND job_type = $3`;
            queryParams.push(scope);
        }

        const statsResult = await client.query(query, queryParams);
        const stats = statsResult.rows[0];

        const totalJobs = parseInt(stats.total_jobs);
        const completed = parseInt(stats.completed);
        const successRate = totalJobs === 0 ? 0 : Math.round((completed / totalJobs) * 100);

        const result = {
            total_jobs: totalJobs,
            completed,
            dead_lettered: parseInt(stats.dead_lettered),
            retrying: parseInt(stats.retrying),
            pending: parseInt(stats.pending),
            success_rate: successRate,
            scope,
            time_range_hours,
            generated_at: new Date().toISOString()
        };

        await client.query(
            `UPDATE jobs 
       SET status = 'COMPLETED', attempt_count = $1, result = $2, completed_at = NOW(), updated_at = NOW()
       WHERE id = $3`,
            [newAttemptCount, JSON.stringify(result), jobId]
        );

        await client.query(
            `INSERT INTO job_attempts (job_id, attempt_number, status)
       VALUES ($1, $2, 'SUCCESS')`,
            [jobId, newAttemptCount]
        );

        console.log(`Job ${jobId} completed — report generated`);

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

module.exports = { processReportJob };