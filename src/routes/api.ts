import { Router } from 'express';
import { createTest, getTest, listTests } from '../controllers/testController';

const router = Router();

router.post('/tests', createTest);
router.get('/tests', listTests);
router.get('/tests/:id', getTest);

export default router;
