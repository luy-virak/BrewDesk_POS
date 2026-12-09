import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  type Auth,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "",
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

if (isFirebaseConfigured) {
  app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);
}

export { auth };

export interface AuthSession {
  uid: string;
  contact: string;
  token: string;
}

function ensureFirebaseAuth(): Auth {
  if (!auth) {
    throw new Error(
      "Firebase Authentication is not configured yet. Add VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, and VITE_FIREBASE_PROJECT_ID to frontend/.env and restart Vite."
    );
  }
  return auth;
}

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: unknown }).code)
      : "";
  const msg = err instanceof Error ? err.message : "";

  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password. Please double-check and try again.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Switch to Sign In instead.";
    case "auth/weak-password":
      return "Password should be at least 6 characters long.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network error. Please check your internet connection.";
    case "auth/operation-not-allowed":
      return "Email/Password sign-in is not enabled in Firebase Authentication.";
    default:
      return msg || "Authentication failed. Please try again.";
  }
}

export async function loginWithGooglePopup(): Promise<AuthSession> {
  const firebaseAuth = ensureFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const result = await signInWithPopup(firebaseAuth, provider);
  const token = await result.user.getIdToken();
  return {
    uid: result.user.uid,
    contact: result.user.email || result.user.displayName || result.user.uid,
    token,
  };
}

export async function loginWithEmailPassword(
  email: string,
  password: string
): Promise<AuthSession> {
  const firebaseAuth = ensureFirebaseAuth();
  const result = await signInWithEmailAndPassword(
    firebaseAuth,
    email.trim(),
    password
  );
  const token = await result.user.getIdToken();
  return {
    uid: result.user.uid,
    contact: result.user.email || email.trim(),
    token,
  };
}

export async function registerWithEmailPassword(
  email: string,
  password: string
): Promise<AuthSession> {
  const firebaseAuth = ensureFirebaseAuth();
  const result = await createUserWithEmailAndPassword(
    firebaseAuth,
    email.trim(),
    password
  );
  const token = await result.user.getIdToken();
  return {
    uid: result.user.uid,
    contact: result.user.email || email.trim(),
    token,
  };
}

export async function resetEmailPassword(email: string): Promise<void> {
  const firebaseAuth = ensureFirebaseAuth();
  await sendPasswordResetEmail(firebaseAuth, email.trim());
}

export async function signOutFirebase(): Promise<void> {
  if (auth) {
    await fbSignOut(auth);
  }
}
