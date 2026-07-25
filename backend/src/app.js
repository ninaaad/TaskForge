require('dotenv').config();
const express = require('express');
const cors = require('cors');
const app = express();
const pool = require('./config/db');
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const authRoutes = require('./routes/auth.routes');
app.use('/api/auth', authRoutes);

const jobRoutes = require('./routes/jobs.routes');
app.use('/api/jobs', jobRoutes);

app.get('/api/health', (req, res) => {
    res.json({ status: 'OK' });
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});