// Load environment variables
require('dotenv').config();

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs-extra');
const { Pool } = require('pg');
const { PrismaClient } = require('@prisma/client');

const app = express();
const PORT = process.env.PORT || 3000;
const prisma = new PrismaClient();

// Configure PostgreSQL connection pool using connection string
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false // May need to be true in production
  }
});

// Test database connection
pool.connect((err, client, done) => {
  if (err) {
    console.error('Error connecting to Neon PostgreSQL database:', err);
  } else {
    console.log('Successfully connected to Neon PostgreSQL database');
    done();
  }
});

// Ensure upload directory exists
const uploadDir = path.join(__dirname, 'uploads');
fs.ensureDirSync(uploadDir);

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, 'img-' + uniqueSuffix + ext);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    const filetypes = /jpeg|jpg|png|gif/;
    const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = filetypes.test(file.mimetype);
    
    if (mimetype && extname) {
      return cb(null, true);
    } else {
      cb(new Error('Only image files are allowed (jpeg, jpg, png, gif)'));
    }
  }
}).single('image');

// Middleware to parse JSON and urlencoded bodies
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded files statically
app.use('/uploads', express.static(uploadDir));

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    status: 'error',
    message: err.message || 'Something went wrong!'
  });
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'UP',
    message: 'Server is running',
    timestamp: new Date().toISOString(),
    database: pool.totalCount > 0 ? 'Connected' : 'Disconnected'
  });
});

// Root endpoint
app.get('/', (req, res) => {
  res.send('Welcome to the Metro Server API');
});

// Upload image and save data endpoint
app.post('/api/images', (req, res, next) => {
  upload(req, res, async (err) => {
    try {
      // Handle multer errors
      if (err instanceof multer.MulterError) {
        return res.status(400).json({ status: 'error', message: err.message });
      } else if (err) {
        return res.status(400).json({ status: 'error', message: err.message });
      }

      // Check if file was uploaded
      if (!req.file) {
        return res.status(400).json({ status: 'error', message: 'No image file uploaded' });
      }

      // Parse numeric fields
      const latitude = parseFloat(req.body.latitude);
      const longitude = parseFloat(req.body.longitude);
      const originalWidth = parseInt(req.body.original_width, 10);
      const originalHeight = parseInt(req.body.original_height, 10);
      
      // Validate required fields
      if (isNaN(latitude) || isNaN(longitude) || isNaN(originalWidth) || isNaN(originalHeight)) {
        // Clean up the uploaded file if validation fails
        await fs.unlink(req.file.path).catch(console.error);
        return res.status(400).json({ 
          status: 'error', 
          message: 'Invalid numeric values for latitude, longitude, or dimensions' 
        });
      }

      // Create image URL (assuming your server is running on localhost:3000 in development)
      const protocol = req.protocol;
      const host = req.get('host');
      const imageUrl = `${protocol}://${host}/uploads/${req.file.filename}`;

      // Save to database using Prisma
      const imageData = await prisma.imageData.create({
        data: {
          latitude,
          longitude,
          timestamp: new Date(req.body.timestamp || Date.now()),
          user_id: req.body.user_id,
          original_width: originalWidth,
          original_height: originalHeight,
          image_url: imageUrl,
          task_id: req.body.task_id || null,
          status: req.body.status || 'start'
        }
      });

      // Return success response
      res.status(201).json({
        status: 'success',
        message: 'Image uploaded successfully',
        data: imageData
      });

    } catch (error) {
      console.error('Error processing upload:', error);
      
      // Clean up the uploaded file if there was an error
      if (req.file) {
        await fs.unlink(req.file.path).catch(console.error);
      }
      
      res.status(500).json({
        status: 'error',
        message: 'Failed to process upload',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  });
});

// Start the server
const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// Handle graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received. Shutting down gracefully');
  server.close(() => {
    console.log('HTTP server closed');
    prisma.$disconnect().then(() => {
      console.log('Prisma Client disconnected');
      process.exit(0);
    });
  });
});