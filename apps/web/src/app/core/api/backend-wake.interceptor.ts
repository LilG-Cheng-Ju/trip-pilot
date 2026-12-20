import { HttpErrorResponse, HttpEventType, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize, tap, timeout } from 'rxjs';

import { getApiBaseUrl } from '../config/runtime-config';
import { BackendWakeService } from '../network/backend-wake.service';
import {
  API_REQUEST_TIMEOUT_MS,
  ConnectivityService,
} from '../network/connectivity.service';
import { NetworkStatusService } from '../network/network-status.service';
import { isConnectivityOrGatewayFailure } from '../utils/http-error.utils';

function isTripilotApiRequest(url: string): boolean {
  const apiBase = getApiBaseUrl();
  if (url.startsWith('/api/v1/')) {
    return true;
  }
  return Boolean(apiBase) && url.startsWith(`${apiBase}/api/v1/`);
}

function isReadMethod(method: string): boolean {
  const normalized = method.toUpperCase();
  return normalized === 'GET' || normalized === 'HEAD';
}

/**
 * Enforces the `15,000 ms` client timeout on Tripilot `/api/v1/*` calls after `authInterceptor`
 * resolves Bearer tokens, routing reads (`>= 4s`) to `ConnectivityService` and writes (`>= 2s`)
 * to `BackendWakeService`.
 */
export const backendWakeInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isTripilotApiRequest(req.url)) {
    return next(req);
  }

  const connectivity = inject(ConnectivityService);
  const wake = inject(BackendWakeService);
  const network = inject(NetworkStatusService);
  const isRead = isReadMethod(req.method);

  const endRead = isRead ? connectivity.beginReadRequest() : null;
  let writeArmed = false;
  if (!isRead && network.isOnline()) {
    wake.beginWriteRequest();
    writeArmed = true;
  }

  let settled = false;
  const finish = (responded: boolean): void => {
    if (settled) {
      return;
    }
    settled = true;
    endRead?.();
    if (writeArmed) {
      wake.endWriteRequest(responded);
    }
  };

  return next(req).pipe(
    timeout(API_REQUEST_TIMEOUT_MS),
    tap({
      next: (event) => {
        if (event.type === HttpEventType.Response) {
          connectivity.recordApiSuccess();
          finish(true);
        }
      },
      error: (err: unknown) => {
        connectivity.recordApiFailure(err);
        const responded =
          err instanceof HttpErrorResponse &&
          err.status > 0 &&
          !isConnectivityOrGatewayFailure(err, network.isOnline());
        finish(responded);
      },
    }),
    finalize(() => {
      finish(false);
    }),
  );
};
