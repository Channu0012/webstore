import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { getBytes, listAll, ref, uploadString } from 'firebase/storage';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'demo-shelfmark';
let testEnv: RulesTestEnvironment;

describe('Cloud Storage Security Rules', () => {
  beforeAll(async () => {
    const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      storage: {
        rules: storageRules,
        host: '127.0.0.1',
        port: 9199,
      },
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearStorage();
  });

  it('denies client writes and directory listing on icons/, allows direct get on known icon path', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminRef = ref(ctx.storage(), 'icons/abc123.png');
      await uploadString(adminRef, 'fake-png-bytes', 'raw', { contentType: 'image/png' });
    });

    const anonStorage = testEnv.unauthenticatedContext().storage();
    const aliceStorage = testEnv.authenticatedContext('alice').storage();

    await assertSucceeds(getBytes(ref(anonStorage, 'icons/abc123.png')));
    await assertFails(listAll(ref(anonStorage, 'icons')));
    await assertFails(listAll(ref(aliceStorage, 'icons')));
    await assertFails(uploadString(ref(aliceStorage, 'icons/evil.svg'), '<svg></svg>', 'raw'));
    await assertFails(uploadString(ref(aliceStorage, 'uploads/file.txt'), 'hello', 'raw'));
  });
});
