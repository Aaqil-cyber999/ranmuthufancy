import { Router, Response } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const settings = await prisma.settings.findMany();
    const settingsMap = settings.reduce((acc, s) => ({ ...acc, [s.key]: s.value }), {} as Record<string, string>);
    res.json({ data: settingsMap });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch settings', error: error.message });
  }
});

router.put('/', authorize('ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const { settings } = req.body;

    if (!settings || typeof settings !== 'object') {
      throw createError(400, 'Settings object is required');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const results: Record<string, string> = {};

      for (const [key, value] of Object.entries(settings)) {
        const setting = await tx.settings.upsert({
          where: { key },
          update: { value: String(value) },
          create: { key, value: String(value) },
        });
        results[setting.key] = setting.value;
      }

      return results;
    });

    res.json({ message: 'Settings updated', data: updated });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to update settings', error: error.message });
  }
});

export default router;
