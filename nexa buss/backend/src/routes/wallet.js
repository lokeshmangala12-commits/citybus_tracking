import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { query } from '../config/db.js';
import { ensureDbUser, requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

function generateTxnCode() {
  return `TXN-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function ensureWallet(userId) {
  const existing = await query('SELECT * FROM wallet_accounts WHERE user_id = $1', [userId]);
  if (existing.rowCount > 0) return existing.rows[0];
  const created = await query(
    `INSERT INTO wallet_accounts (user_id, balance_inr, is_sandbox)
     VALUES ($1, 500.00, TRUE)
     RETURNING *`,
    [userId]
  );
  return created.rows[0];
}

// Get wallet balance & transaction history
router.get('/me', async (req, res, next) => {
  try {
    const dbUser = await ensureDbUser(req.user);
    const wallet = await ensureWallet(dbUser.id);
    const txns = await query(
      `SELECT * FROM wallet_transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40`,
      [dbUser.id]
    );
    res.json({
      wallet: {
        id: wallet.id,
        balanceInr: Number(wallet.balance_inr),
        currency: wallet.currency,
        isSandbox: true,
        sandboxNotice: 'Payment gateway sandbox active — simulated UPI & Wallet transactions only.',
      },
      transactions: txns.rows,
    });
  } catch (err) {
    next(err);
  }
});

const addMoneySchema = z.object({
  amountInr: z.coerce.number().min(10).max(10000),
  paymentMethod: z.enum(['SANDBOX_UPI', 'SANDBOX_CARD', 'SANDBOX_NETBANKING']).default('SANDBOX_UPI'),
  upiId: z.string().max(80).optional(),
});

// Add money via sandbox UPI / Card
router.post('/add-money', async (req, res, next) => {
  try {
    const parsed = addMoneySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid top-up payload', details: parsed.error.flatten() });
    }
    const { amountInr, paymentMethod, upiId } = parsed.data;
    const dbUser = await ensureDbUser(req.user);
    await ensureWallet(dbUser.id);

    const upd = await query(
      `UPDATE wallet_accounts SET balance_inr = balance_inr + $1, updated_at = NOW()
       WHERE user_id = $2 RETURNING *`,
      [amountInr, dbUser.id]
    );

    const txnCode = generateTxnCode();
    const receipt = {
      transactionId: txnCode,
      mode: 'SANDBOX_PAYMENT_GATEWAY',
      method: paymentMethod,
      upiId: upiId || 'demo@upi',
      amountInr,
      status: 'SUCCESS',
      timestamp: new Date().toISOString(),
    };

    const txnRes = await query(
      `INSERT INTO wallet_transactions (transaction_code, user_id, txn_type, payment_method, amount_inr, reference_code, description, receipt_json)
       VALUES ($1, $2, 'TOPUP', $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        txnCode,
        dbUser.id,
        paymentMethod,
        amountInr,
        upiId || 'SANDBOX-UPI',
        `Wallet top-up via ${paymentMethod}`,
        JSON.stringify(receipt),
      ]
    );

    res.status(201).json({
      balanceInr: Number(upd.rows[0].balance_inr),
      transaction: txnRes.rows[0],
      receipt,
    });
  } catch (err) {
    next(err);
  }
});

const paySchema = z.object({
  amountInr: z.coerce.number().positive().max(10000),
  txnType: z.enum(['TICKET_PAYMENT', 'PASS_PAYMENT', 'METRO_PAYMENT']).default('TICKET_PAYMENT'),
  paymentMethod: z.enum(['WALLET', 'SANDBOX_UPI']).default('WALLET'),
  referenceCode: z.string().max(64).optional(),
  description: z.string().max(200).optional(),
});

// Pay for a ticket, pass, or metro ride
router.post('/pay', async (req, res, next) => {
  try {
    const parsed = paySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid payment payload', details: parsed.error.flatten() });
    }
    const { amountInr, txnType, paymentMethod, referenceCode, description } = parsed.data;
    const dbUser = await ensureDbUser(req.user);
    const wallet = await ensureWallet(dbUser.id);

    let newBalance = Number(wallet.balance_inr);
    if (paymentMethod === 'WALLET') {
      if (newBalance < amountInr) {
        return res.status(402).json({ error: 'Insufficient sandbox wallet balance. Please add money first.' });
      }
      const upd = await query(
        `UPDATE wallet_accounts SET balance_inr = balance_inr - $1, updated_at = NOW()
         WHERE user_id = $2 RETURNING balance_inr`,
        [amountInr, dbUser.id]
      );
      newBalance = Number(upd.rows[0].balance_inr);
    }

    const txnCode = generateTxnCode();
    const receipt = {
      transactionId: txnCode,
      mode: 'SANDBOX_PAYMENT_GATEWAY',
      method: paymentMethod,
      amountInr,
      referenceCode: referenceCode || txnCode,
      status: 'PAID',
      timestamp: new Date().toISOString(),
    };

    const txnRes = await query(
      `INSERT INTO wallet_transactions (transaction_code, user_id, txn_type, payment_method, amount_inr, reference_code, description, receipt_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        txnCode,
        dbUser.id,
        txnType,
        paymentMethod,
        amountInr,
        referenceCode || null,
        description || `${txnType} (${paymentMethod})`,
        JSON.stringify(receipt),
      ]
    );

    res.status(201).json({
      balanceInr: newBalance,
      transaction: txnRes.rows[0],
      receipt,
    });
  } catch (err) {
    next(err);
  }
});

// Request sandbox refund for a payment transaction
router.post('/refund/:id', async (req, res, next) => {
  try {
    const dbUser = await ensureDbUser(req.user);
    const txnRes = await query(
      `SELECT * FROM wallet_transactions WHERE id = $1 AND user_id = $2`,
      [req.params.id, dbUser.id]
    );
    if (txnRes.rowCount === 0) {
      return res.status(404).json({ error: 'Transaction not found' });
    }
    const txn = txnRes.rows[0];
    if (txn.txn_type === 'TOPUP' || txn.txn_type === 'REFUND') {
      return res.status(400).json({ error: 'Only ticket/pass/metro payments can be refunded' });
    }
    if (txn.refund_status === 'REFUNDED') {
      return res.status(409).json({ error: 'Transaction already refunded' });
    }

    await query(`UPDATE wallet_transactions SET refund_status = 'REFUNDED' WHERE id = $1`, [txn.id]);
    const updWallet = await query(
      `UPDATE wallet_accounts SET balance_inr = balance_inr + $1, updated_at = NOW()
       WHERE user_id = $2 RETURNING balance_inr`,
      [txn.amount_inr, dbUser.id]
    );

    const refundCode = generateTxnCode();
    const refundTxn = await query(
      `INSERT INTO wallet_transactions (transaction_code, user_id, txn_type, payment_method, amount_inr, reference_code, description, refund_status)
       VALUES ($1, $2, 'REFUND', 'SANDBOX_REFUND', $3, $4, $5, 'REFUNDED')
       RETURNING *`,
      [
        refundCode,
        dbUser.id,
        txn.amount_inr,
        txn.transaction_code,
        `Sandbox refund for ${txn.transaction_code}`,
      ]
    );

    res.json({
      refunded: true,
      balanceInr: Number(updWallet.rows[0].balance_inr),
      refundTransaction: refundTxn.rows[0],
    });
  } catch (err) {
    next(err);
  }
});

export default router;
