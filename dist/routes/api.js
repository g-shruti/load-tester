"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const testController_1 = require("../controllers/testController");
const router = (0, express_1.Router)();
router.post('/tests', testController_1.createTest);
router.get('/tests', testController_1.listTests);
router.get('/tests/:id', testController_1.getTest);
exports.default = router;
