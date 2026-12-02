import { setGlobalOptions } from 'firebase-functions/v2';

// Fractional CPU and single-request concurrency keep deployments within regional quota.
setGlobalOptions({ region: 'us-central1', cpu: 0.083, concurrency: 1 });
