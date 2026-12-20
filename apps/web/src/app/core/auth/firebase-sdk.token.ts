import { InjectionToken } from '@angular/core';

import { FirebaseWebConfig } from '../config/runtime-config';

export interface FirebaseUserLike {
  readonly uid?: string | null;
  readonly email: string | null;
  readonly displayName: string | null;
  readonly photoURL: string | null;
  getIdToken(): Promise<string>;
}

export interface FirebaseAuthHandle {
  onIdTokenChanged(
    callback: (user: FirebaseUserLike | null) => void | Promise<void>,
  ): () => void;
  signInWithGoogle(): Promise<FirebaseUserLike>;
  signInWithEmail(email: string, password: string): Promise<FirebaseUserLike>;
  signUpWithEmail(email: string, password: string): Promise<FirebaseUserLike>;
  signOut(): Promise<void>;
}

export interface FirebaseAuthProvider {
  connect(config: FirebaseWebConfig): Promise<FirebaseAuthHandle>;
}

/**
 * InjectionToken wrapping the locally bundled `firebase` SDK behind a lazy dynamic
 * import so initial bundle size stays small, CSP stays self-hosted, and tests can
 * supply deterministic doubles without external CDN network dependencies.
 */
export const FIREBASE_AUTH_PROVIDER = new InjectionToken<FirebaseAuthProvider>(
  'FIREBASE_AUTH_PROVIDER',
  {
    providedIn: 'root',
    factory: () => ({
      async connect(config: FirebaseWebConfig): Promise<FirebaseAuthHandle> {
        const [appMod, authMod] = await Promise.all([
          import('firebase/app'),
          import('firebase/auth'),
        ]);
        const app =
          appMod.getApps().length > 0 ? appMod.getApp() : appMod.initializeApp(config);
        const auth = authMod.getAuth(app);
        return {
          onIdTokenChanged: (callback) =>
            authMod.onIdTokenChanged(auth, (user) => {
              void callback(user);
            }),
          signInWithGoogle: async () => {
            const provider = new authMod.GoogleAuthProvider();
            const result = await authMod.signInWithPopup(auth, provider);
            return result.user;
          },
          signInWithEmail: async (email, password) => {
            const result = await authMod.signInWithEmailAndPassword(auth, email, password);
            return result.user;
          },
          signUpWithEmail: async (email, password) => {
            const result = await authMod.createUserWithEmailAndPassword(
              auth,
              email,
              password,
            );
            return result.user;
          },
          signOut: () => authMod.signOut(auth),
        };
      },
    }),
  },
);
