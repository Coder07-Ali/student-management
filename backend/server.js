// backend/server.js
require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const session = require('express-session');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
const port = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static('../frontend')); // Serve frontend files

// Database Connection
const pool = new Pool({
    user: process.env.DB_USER || 'postgres',
    host: process.env.DB_HOST || 'localhost',
    database: process.env.DB_NAME || 'school_db',
    password: process.env.DB_PASS || 'password',
    port: 5432,
});

// Session Setup
app.use(session({
    secret: 'school_secret_key',
    resave: false,
    saveUninitialized: true
}));

// --- Middleware for Auth Protection ---
const isAuthenticated = (req, res, next) => {
    if (req.session.user) next();
    else res.status(401).json({ message: 'Unauthorized' });
};

// --- ROUTES ---

// 1. Login
app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;
    try {
        const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
        if (result.rows.length > 0) {
            const validPassword = await bcrypt.compare(password, result.rows[0].password);
            if (validPassword) {
                req.session.user = result.rows[0];
                res.json({ message: 'Login Success' });
            } else {
                res.status(400).json({ message: 'Invalid Password' });
            }
        } else {
            res.status(400).json({ message: 'User not found' });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2. Logout
app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ message: 'Logged out' });
});

// 3. Dashboard Stats
app.get('/api/dashboard', isAuthenticated, async (req, res) => {
    try {
        const studentCount = await pool.query('SELECT COUNT(*) FROM students');
        // Dummy subject count
        const subjectCount = 5; 
        
        // Get average percentage (Complex query simplified for demo)
        // In real app, calculate via stored procedure or complex join
        
        res.json({ 
            totalStudents: studentCount.rows[0].count,
            totalSubjects: subjectCount
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 4. Student CRUD
app.get('/api/students', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM students ORDER BY id DESC');
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/students', async (req, res) => {
    const { name, roll_no, class: studentClass, section, contact } = req.body;
    try {
        await pool.query(
            'INSERT INTO students (name, roll_no, class, section, contact) VALUES ($1, $2, $3, $4, $5)',
            [name, roll_no, studentClass, section, contact]
        );
        res.json({ message: 'Student Added' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/students/:id', async (req, res) => {
    try {
        await pool.query('DELETE FROM students WHERE id = $1', [req.params.id]);
        res.json({ message: 'Student Deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 5. Marks & Result Logic
app.post('/api/marks', async (req, res) => {
    const { studentId, marksData } = req.body; // marksData = [{subject: 'Math', marks: 90}, ...]
    
    try {
        // Delete old marks first
        await pool.query('DELETE FROM marks WHERE student_id = $1', [studentId]);
        
        // Insert new marks
        for (let m of marksData) {
            await pool.query(
                'INSERT INTO marks (student_id, subject, marks) VALUES ($1, $2, $3)',
                [studentId, m.subject, m.marks]
            );
        }
        res.json({ message: 'Marks Saved' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/result/:id', async (req, res) => {
    try {
        const studentRes = await pool.query('SELECT * FROM students WHERE id = $1', [req.params.id]);
        const marksRes = await pool.query('SELECT * FROM marks WHERE student_id = $1', [req.params.id]);
        
        if(studentRes.rows.length === 0) return res.status(404).json({message: "Not found"});

        const student = studentRes.rows[0];
        const marks = marksRes.rows;

        // Calculation Logic
        let totalMarks = 0;
        marks.forEach(m => totalMarks += parseInt(m.marks));
        const percentage = (totalMarks / (marks.length * 100)) * 100;
        
        let grade = 'Fail';
        if (percentage >= 80) grade = 'A+';
        else if (percentage >= 70) grade = 'A';
        else if (percentage >= 60) grade = 'B';
        else if (percentage >= 50) grade = 'C';

        res.json({ student, marks, totalMarks, percentage: percentage.toFixed(2), grade });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Create Admin Account Route (Run once)
app.get('/setup', async (req, res) => {
    const hash = await bcrypt.hash('admin123', 10);
    try {
        await pool.query('INSERT INTO users (email, password) VALUES ($1, $2)', ['admin@school.com', hash]);
        res.send('Admin Created');
    } catch(e) {
        res.send('Admin already exists');
    }
});

app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
});