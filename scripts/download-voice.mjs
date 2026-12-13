import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { voiceAssets } from '../shared/voiceAssets.js';

await mkdir('voice', { recursive: true });

await Promise.all(voiceAssets.map(async ({url, hash, name}) => {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {signal: AbortSignal.timeout(120000)});
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (createHash('sha256').update(bytes).digest('base64') !== hash) throw new Error('Invalid checksum');
      await writeFile('voice/' + name, bytes);
      console.log('Verified ' + name);
      return;
    } catch (error) {
      if (attempt === 3) throw new Error('Could not bundle ' + name, {cause: error});
      await wait(attempt * 1500);
    }
  }
}));
