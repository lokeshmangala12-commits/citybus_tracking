import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateNonce,
  generatePassCode,
  generateQrSvg,
  generateTicketCode,
  signQrToken,
  verifyQrToken,
} from '../src/services/qrService.js';
import { classifyCapacity } from '../src/services/capacityService.js';
import { calculateTicketFare } from '../src/routes/tickets.js';

test('QR token signing and verification rejects tampered tokens', () => {
  const code = generatePassCode();
  const nonce = generateNonce();
  assert.ok(code.startsWith('NB-PASS-'));
  assert.equal(nonce.length, 32);

  const token = signQrToken({ type: 'PASS', code, nonce });
  const verified = verifyQrToken(token);
  assert.equal(verified.valid, true);
  assert.equal(verified.type, 'PASS');
  assert.equal(verified.code, code);
  assert.equal(verified.nonce, nonce);

  // Tamper with code inside token
  const tampered = token.replace(code, 'NB-PASS-000000000000');
  const rejected = verifyQrToken(tampered);
  assert.equal(rejected.valid, false);
});

test('QR SVG generator produces valid SVG markup', () => {
  const tkt = generateTicketCode();
  const token = signQrToken({ type: 'TICKET', code: tkt, nonce: generateNonce() });
  const svg = generateQrSvg(token, 200);
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.includes('</svg>'));
  assert.ok(svg.includes('<path d="M'));
});

test('classifyCapacity returns all four occupancy tiers', () => {
  assert.equal(classifyCapacity(10, 45).status, 'AVAILABLE_SEATS');
  assert.equal(classifyCapacity(25, 45).status, 'MODERATE_OCCUPANCY');
  assert.equal(classifyCapacity(38, 45).status, 'NEARLY_FULL');
  assert.equal(classifyCapacity(44, 45).status, 'FULL_BUS');
});

test('calculateTicketFare differentiates AC and Ordinary services', () => {
  const ord = calculateTicketFare({ distanceKm: 10, serviceType: 'Ordinary' });
  const ac = calculateTicketFare({ distanceKm: 10, serviceType: 'Vajra AC' });
  assert.ok(ac > ord);
  assert.ok(ord >= 10);
});
