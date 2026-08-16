import { Router, Response } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';
import { txn } from '../utils/txn';

const router = Router();
router.use(authenticate);

// A cashier may only change the receipt-printer settings. Everything else
// (business info, tax/currency, inventory, barcode label printer) stays
// admin-only. Mirrors CASHIER_SETTING_KEYS in client SettingsPage.
const CASHIER_ALLOWED_KEYS = new Set(['paperSize', 'printerMode', 'printerName', 'autoPrint']);

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const settings = await prisma.settings.findMany();
    const settingsMap = settings.reduce((acc, s) => ({ ...acc, [s.key]: s.value }), {} as Record<string, string>);
    res.json({ data: settingsMap });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch settings' });
  }
});

router.put('/', authorize('ADMIN', 'CASHIER'), async (req: AuthRequest, res: Response) => {
  try {
    let { settings } = req.body;

    if (!settings || typeof settings !== 'object') {
      throw createError(400, 'Settings object is required');
    }

    if (req.user!.role === 'CASHIER') {
      const filtered: Record<string, string> = {};
      for (const [key, value] of Object.entries(settings)) {
        if (CASHIER_ALLOWED_KEYS.has(key)) filtered[key] = String(value);
      }
      settings = filtered;
      if (Object.keys(settings).length === 0) {
        throw createError(403, 'Cashiers can only update printer and receipt settings');
      }
    }

    const updated = await txn(async (tx) => {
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
    res.status(500).json({ message: 'Failed to update settings' });
  }
});

export default router;
