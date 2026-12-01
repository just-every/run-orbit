import branding from '../../../branding.json' with { type: 'json' };
import { orbitConfig } from "../../../ext/config";
import { parseProductConfig } from "../../shared/public-config";

// The client composition mount is one of the two allowed core-to-extension imports.
const configuredName = (branding as { name?: string }).name?.trim();
export const publicProductConfig = parseProductConfig({ ...orbitConfig, public: { ...orbitConfig.public, name: configuredName || orbitConfig.public.name } }).public;
