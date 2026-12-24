import { apiFetch, initNavbar } from './common.js';

initNavbar('wallet');

async function loadWallet() {
  const data = await apiFetch('/api/v1/wallet/me');
  document.getElementById('walletBalance').textContent = `₹${Number(data.wallet.balanceInr).toFixed(2)}`;
  document.getElementById('sandboxNotice').textContent = data.wallet.sandboxNotice;

  const txns = data.transactions || [];
  const el = document.getElementById('walletHistoryTable');
  if (!txns.length) {
    el.innerHTML = '<p class="muted">No wallet transactions yet.</p>';
    return;
  }

  el.innerHTML = `
    <table>
      <thead>
        <tr><th>Transaction ID</th><th>Type</th><th>Method</th><th>Amount</th><th>Refund Status</th><th>Date</th><th>Action</th></tr>
      </thead>
      <tbody>
        ${txns
          .map(
            (t) => `
          <tr>
            <td><strong>${t.transaction_code}</strong></td>
            <td>${t.txn_type}</td>
            <td><span class="badge badge-demo">${t.payment_method}</span></td>
            <td>₹${Number(t.amount_inr).toFixed(2)}</td>
            <td><span class="badge ${t.refund_status === 'REFUNDED' ? 'badge-success' : 'badge-info'}">${t.refund_status}</span></td>
            <td>${new Date(t.created_at).toLocaleString()}</td>
            <td>
              ${
                t.txn_type !== 'TOPUP' && t.txn_type !== 'REFUND' && t.refund_status === 'NONE'
                  ? `<button class="btn btn-secondary refund-btn" data-id="${t.id}" type="button" style="padding:4px 8px;font-size:0.78rem;">Request Refund</button>`
                  : '--'
              }
            </td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>
  `;

  el.querySelectorAll('.refund-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiFetch(`/api/v1/wallet/refund/${btn.dataset.id}`, { method: 'POST' });
      await loadWallet();
    });
  });
}

document.getElementById('addMoneyForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await apiFetch('/api/v1/wallet/add-money', {
    method: 'POST',
    body: JSON.stringify({
      amountInr: Number(document.getElementById('topupAmount').value),
      paymentMethod: document.getElementById('topupMethod').value,
      upiId: document.getElementById('topupUpi').value,
    }),
  });

  document.getElementById('receiptBox').innerHTML = `
    <div class="card" style="background:var(--surface-alt);line-height:1.7;">
      <div><strong>Transaction ID:</strong> ${res.receipt.transactionId}</div>
      <div><strong>Status:</strong> <span class="badge badge-success">${res.receipt.status}</span></div>
      <div><strong>Method:</strong> ${res.receipt.method}</div>
      <div><strong>Amount:</strong> ₹${res.receipt.amountInr}</div>
      <div><strong>Timestamp:</strong> ${new Date(res.receipt.timestamp).toLocaleString()}</div>
      <div class="muted" style="font-size:0.78rem;">Sandbox payment receipt — no real money charged.</div>
    </div>`;

  await loadWallet();
});

loadWallet().catch(console.error);
