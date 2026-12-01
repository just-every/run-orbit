import type { ProductConfig } from '../../src/core/shared/public-config';

export const orbitConfig = {
  public: {
    name: 'Harbour & Vine',
    description: 'Private tastings, group bookings and wine orders at our Carlton and Richmond shops.',
    accentColor: '#702544',
    imageUrl: null,
    showPoweredByCredit: false,
  },
  demo: { enabled: false },
} satisfies ProductConfig;
