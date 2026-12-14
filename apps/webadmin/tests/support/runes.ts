import { installRunes } from '@edaya/web-testing/runes';
import { afterEach } from 'bun:test';
import { disposeStores } from './store';

installRunes();
afterEach(disposeStores);
