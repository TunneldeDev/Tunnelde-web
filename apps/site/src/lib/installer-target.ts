type Hints = { platform?: string; architecture?: string; bitness?: string };
type Browser = Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> & {
  userAgentData?: Hints & {
    mobile?: boolean;
    getHighEntropyValues?: (keys: string[]) => Promise<Hints>;
  };
};

function architecture({ architecture = '', bitness }: Hints) {
  if (bitness && bitness !== '64') return;
  if (/^(x64|amd64|x86_64)$/i.test(architecture)) return 'x64';
  if (/^(arm64|aarch64)$/i.test(architecture)) return 'arm64';
  if (bitness !== '64') return;
  if (architecture === 'x86') return 'x64';
  if (architecture === 'arm') return 'arm64';
}

// A reduced Chromium UA can advertise x64 even on other architectures.
// Never override missing, denied or 32-bit client hints with that value.
function legacyArchitecture(ua: string) {
  if (/\b(?:Chrome|Chromium|Edg)\/|\b(?:i[3-6]86|ia32|armv7l?|WOW64)\b/i.test(ua)) return;
  const intel = /\b(?:x64|amd64|x86_64)\b/i.test(ua);
  const arm = /\b(?:arm64|aarch64)\b/i.test(ua);
  if (intel !== arm) return intel ? 'x64' : 'arm64';
}

export async function installerTarget(browser: Browser) {
  const { userAgent: ua, userAgentData: data, platform, maxTouchPoints } = browser;
  if (data?.mobile || /Android|iPad|iPhone|iPod|Mobile|CrOS/i.test(ua)) return;
  const system = data?.platform || platform || ua;
  const os = /\bWin(?:dows|32|64)\b/i.test(system)
    ? 'windows'
    : /\bMac(?:OS|Intel|intosh|PPC)?\b/i.test(system)
      ? 'mac'
      : /\bLinux\b/i.test(system)
        ? 'linux'
        : null;
  // iPadOS in desktop mode reports Macintosh and MacIntel.
  if (!os || (os === 'mac' && maxTouchPoints > 1)) return;

  let arch;
  if (data) {
    try {
      const hints = await data.getHighEntropyValues?.(['architecture', 'bitness']);
      arch = architecture(hints ?? data);
    } catch {
      // Denied architecture hints still leave the platform available.
    }
  } else {
    arch = legacyArchitecture(ua);
  }
  if (arch) return { os, arch };
  // Safari reports MacIntel on both Intel and Apple Silicon. Offer both builds.
  if (os === 'mac') return { os };
}
