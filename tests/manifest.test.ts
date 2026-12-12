import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '..');

describe('extension manifest & release metadata', () => {
  it('keeps package.json and manifest.json versions synced with zero required permissions', () => {
    const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as {
      version: string;
      license?: string;
    };
    const manifest = JSON.parse(
      readFileSync(resolve(ROOT, 'public/manifest.json'), 'utf8')
    ) as {
      version: string;
      permissions?: string[];
      optional_permissions?: string[];
      icons: Record<string, string>;
      browser_specific_settings: {
        gecko: {
          id: string;
          strict_min_version: string;
          data_collection_permissions?: {
            required?: string[];
          };
        };
      };
    };

    expect(manifest.version).toBe(pkg.version);
    expect(pkg.license).toBe('AGPL-3.0-only');

    const licensePath = resolve(ROOT, 'LICENSE');
    expect(existsSync(licensePath)).toBe(true);
    const licenseText = readFileSync(licensePath, 'utf8');
    expect(licenseText).toContain('GNU AFFERO GENERAL PUBLIC LICENSE');
    expect(licenseText).toContain('Version 3, 19 November 2007');
    expect(manifest.permissions).toBeUndefined();
    expect(manifest.optional_permissions).toEqual(['tabs']);
    expect(manifest.browser_specific_settings.gecko.data_collection_permissions?.required).toEqual([
      'none',
    ]);
    expect(manifest.browser_specific_settings.gecko.id).not.toContain('@local');

    for (const size of ['48', '96', '128']) {
      const iconRel = manifest.icons[size];
      expect(iconRel).toBeTruthy();
      expect(existsSync(resolve(ROOT, 'public', iconRel))).toBe(true);
    }
  });
});
