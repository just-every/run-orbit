/** Orbit stores a References chain with the directly answered Message-ID last. */
export function outboundThreadHeaders(references?:string):Record<string,string>{
 if(!references?.trim())return {};
 return {'References':references,'In-Reply-To':references.trim().split(/\s+/).at(-1)!};
}
