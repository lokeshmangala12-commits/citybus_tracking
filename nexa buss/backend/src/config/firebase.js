import admin from 'firebase-admin';
import { config } from './env.js';

let firebaseInitialized = false;

export function initFirebase() {
  if (firebaseInitialized || admin.apps.length > 0) {
    firebaseInitialized = true;
    return admin;
  }

  const { projectId, clientEmail, privateKey } = config.firebase;
  if (!projectId || !clientEmail || !privateKey) {
    console.warn(
      '[Firebase] Credentials not configured in environment. Running without live Firebase Admin verification.'
    );
    return null;
  }

  admin.initializeApp({
    credential: admin.credential.cert({
      projectId,
      clientEmail,
      privateKey,
    }),
  });
  firebaseInitialized = true;
  return admin;
}

export function getFirebaseAdmin() {
  return firebaseInitialized ? admin : null;
}
