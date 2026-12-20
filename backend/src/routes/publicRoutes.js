const express = require('express');
const { getImpact } = require('../controllers/publicController');

const router = express.Router();

// No login: headline numbers for the landing page.
router.get('/impact', getImpact);

module.exports = router;
