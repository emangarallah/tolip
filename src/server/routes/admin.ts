import { Router, type Request, type Response, type NextFunction } from 'express';
import { db, generateToken } from '../db.ts';
import { clearLoginAttempts, isLoginRateLimited, requireAdmin } from '../middleware/admin-auth.ts';

const router = Router();

// ==========================================
// 5. Admin Authentication & Dashboard Stats
// ==========================================
router.use('/api/admin', (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  next();
});

router.post('/api/admin/login', async (req: Request, res: Response) => {
  try {
    if (await isLoginRateLimited(req)) {
      res.setHeader('Retry-After', '900');
      res.status(429).json({ error: 'تم تجاوز عدد محاولات تسجيل الدخول. حاول بعد 15 دقيقة.' });
      return;
    }

    const { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'البريد الإلكتروني وكلمة المرور مطلوبان بصيغة صحيحة' });
      return;
    }
    if (!email || !password) {
      res.status(400).json({ error: 'البريد الإلكتروني وكلمة المرور مطلوبان' });
      return;
    }

    let isValid = db.verifyAdminCredentials(email.trim(), password);
    if (!isValid && db.matchesAdminBootstrapCredentials(email.trim(), password)) {
      isValid = await db.completeAdminBootstrap(email.trim(), password) &&
        db.verifyAdminCredentials(email.trim(), password);
    }
    if (!isValid) {
      res.status(401).json({ error: 'بيانات الدخول غير صحيحة. يرجى التأكد من البريد وكلمة المرور.' });
      return;
    }
    // Elevate this trusted transaction only after the password was verified.
    await db.authorizeAuthenticatedAdmin();

    // Disable deployment-secret bootstrap once the owner has authenticated successfully.
    db.markAdminBootstrapCompleted();

    const admin = db.getAdminInfo();
    await clearLoginAttempts(req);
    const session = await db.createAdminSession();
    const token = generateToken({
      email: admin.email,
      id: admin.id,
      sessionVersion: db.getAdminSessionVersion(),
      sessionId: session.sessionId,
      role: 'admin',
    }, session.expiresAt);

    res.json({
      success: true,
      token,
      user: admin,
    });
  } catch (err) {
    res.status(500).json({ error: 'فشل في تسجيل الدخول' });
  }
});

router.get('/api/admin/me', requireAdmin, (req: Request, res: Response) => {
  try {
    const admin = db.getAdminInfo();
    res.json(admin);
  } catch (err) {
    res.status(500).json({ error: 'فشل في التحقق من المستخدم' });
  }
});

router.post('/api/admin/logout', requireAdmin, async (req: Request, res: Response) => {
  try {
    await db.revokeAdminSession((req as any).admin.sessionId);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'تعذر إنهاء جلسة المسؤول' });
  }
});

router.post('/api/admin/change-password', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { currentPassword, newEmail, newPassword } = req.body || {};
    const allowedFields = new Set(['currentPassword', 'newEmail', 'newPassword']);
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) ||
        Object.keys(req.body).some((key) => !allowedFields.has(key))) {
      res.status(400).json({ error: 'بيانات تحديث الحساب غير صحيحة.' });
      return;
    }
    if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > 256) {
      res.status(400).json({ error: 'كلمة المرور الحالية مطلوبة.' });
      return;
    }
    if (newEmail !== undefined &&
        (typeof newEmail !== 'string' || newEmail.length > 254 ||
         !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(newEmail.trim()))) {
      res.status(400).json({ error: 'البريد الإلكتروني الجديد غير صحيح.' });
      return;
    }
    if (newPassword !== undefined &&
        (typeof newPassword !== 'string' || newPassword.length < 12 || newPassword.length > 128)) {
      res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون بين 12 و128 حرفًا.' });
      return;
    }
    if (newEmail === undefined && newPassword === undefined) {
      res.status(400).json({ error: 'أدخلي بريدًا إلكترونيًا جديدًا أو كلمة مرور جديدة.' });
      return;
    }

    const admin = db.getAdminInfo();

    // Verify current password first
    if (!db.verifyAdminCredentials(admin.email, currentPassword)) {
      res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة.' });
      return;
    }

    const updated = db.updateAdminCredentials(newEmail, newPassword);
    const session = await db.createAdminSession();
    const newToken = generateToken({
      email: updated.email,
      id: updated.id,
      sessionVersion: db.getAdminSessionVersion(),
      sessionId: session.sessionId,
      role: 'admin',
    }, session.expiresAt);

    res.json({
      success: true,
      message: 'تم تحديث بيانات المسؤول بنجاح',
      user: updated,
      token: newToken,
    });
  } catch (err) {
    res.status(500).json({ error: 'فشل في تحديث بيانات الحساب' });
  }
});

router.get('/api/admin/reports', requireAdmin, async (req: Request, res: Response) => {
  try {
    const allowedPeriods = ['daily', 'weekly', 'monthly', 'yearly'] as const;
    const requestedPeriod = typeof req.query.period === 'string' ? req.query.period : 'monthly';
    if (!allowedPeriods.includes(requestedPeriod as typeof allowedPeriods[number])) {
      res.status(400).json({ error: 'نوع تقرير المبيعات غير صحيح.' });
      return;
    }

    const currentYear = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Aden', year: 'numeric' }).format(new Date()));
    const currentMonth = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Aden', month: 'numeric' }).format(new Date()));
    const year = req.query.year === undefined ? currentYear : Number(req.query.year);
    const month = req.query.month === undefined ? currentMonth : Number(req.query.month);

    if (!Number.isInteger(year) || year < 1970 || year > 2100 ||
        !Number.isInteger(month) || month < 1 || month > 12) {
      res.status(400).json({ error: 'السنة أو الشهر المحدد غير صحيح.' });
      return;
    }

    const report = await db.getAdminSalesReport(
      requestedPeriod as typeof allowedPeriods[number],
      year,
      month
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json(report);
  } catch (err) {
    console.error('Admin sales report failed:', err);
    res.status(500).json({ error: 'تعذر إنشاء تقرير المبيعات حاليًا.' });
  }
});

router.get('/api/admin/stats', requireAdmin, async (req: Request, res: Response) => {
  try {
    const stats = await db.getAdminStatsForDashboard();
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: 'فشل في استخراج إحصائيات المتجر' });
  }
});

export default router;
