// Next normally installs this before loading its request/cache async stores.
import { AsyncLocalStorage } from 'node:async_hooks';
Object.assign(globalThis, { AsyncLocalStorage });
