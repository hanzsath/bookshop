/** Application identity is presentation metadata, not an owner's business profile. */
export const APPLICATION_IDENTITY = 'Bookshop Management';

export interface BusinessProfile {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
}

const EMPTY_BUSINESS_PROFILE: BusinessProfile = {
  name: '',
  tagline: '',
  address: '',
  phone: '',
  email: '',
};

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function configuredString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Reads only configured values; missing business identity stays explicitly empty. */
export function resolveBusinessProfile(value: unknown): BusinessProfile {
  const source = record(value);
  return {
    name: configuredString(source.name),
    tagline: configuredString(source.tagline),
    address: configuredString(source.address),
    phone: configuredString(source.phone),
    email: configuredString(source.email),
  };
}

/** Returns the configured identity for snapshot-producing workflows, if present. */
export function configuredBusinessName(value: unknown): string | null {
  const name = resolveBusinessProfile(value).name.trim();
  return name || null;
}

/** A neutral label for documents that need a visible heading while unconfigured. */
export function resolveBusinessPresentation(value: unknown): BusinessProfile {
  const profile = resolveBusinessProfile(value);
  return { ...profile, name: profile.name.trim() ? profile.name : APPLICATION_IDENTITY };
}

export function emptyBusinessProfile(): BusinessProfile {
  return { ...EMPTY_BUSINESS_PROFILE };
}
