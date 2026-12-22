import {sameCompanyName,similarCompanyName,foldedText} from './company-name';

export interface SavedCompany {id:string;name:string;domain:string|null}
/** A saved company a lead's company might be. Orbit did not join them. */
export interface MaybeSame {id:string;name:string;why:string}
export interface CompanyMatch {
  /** The saved company this lead belongs to. */
  company:SavedCompany|null;
  maybe:MaybeSame[];
  /** Why the lead was not joined to a company it might belong to. */
  apart?:string;
}

const listed = 5;

/** PROSPECT-001: which saved company a lead belongs to. A name given on purpose decides before a shared
 * mail domain does; a domain decides only for a lead without a name. What stays unsure is named, not joined. */
export class CompanyMatcher {
  private names:Promise<SavedCompany[]>|null = null;
  constructor(private readonly db:D1Database) {}

  /** The company that has this domain as its own. */
  byDomain(domainKey:string|null) {
    if (!domainKey) return Promise.resolve(null);
    return this.db.prepare(`SELECT id,name,primary_domain_key AS domain FROM companies WHERE id IN(
      SELECT id FROM companies WHERE primary_domain_key=?1 UNION SELECT survivor_id FROM record_aliases WHERE record_type='company' AND identity_key=?1) LIMIT 1`)
      .bind(domainKey).first<SavedCompany>();
  }

  byId(id:string) {
    return this.db.prepare('SELECT id,name,primary_domain_key AS domain FROM companies WHERE id=?').bind(id).first<SavedCompany>();
  }

  /** A company this call saved, for the leads after it. */
  async saved(company:SavedCompany) {
    if (this.names) (await this.names).push(company);
  }

  async find(name:string|undefined, domainKey:string|null, owner:SavedCompany|null):Promise<CompanyMatch> {
    if (!name) return owner ? this.unnamed(domainKey!,owner) : {company:null,maybe:[]};
    if (owner && this.sameAs(name,owner)) return {company:owner,maybe:[]};
    const companies = await (this.names ??= this.all()), same = companies.filter(company=>sameCompanyName(name,company.name));
    if (!domainKey) {
      const exact = same.filter(company=>foldedText(company.name)===foldedText(name)), one = exact.length===1 ? exact : same;
      if (one.length===1) return {company:one[0]!,maybe:[]};
      return {company:null,...this.unsure(same.map(company=>this.named(company)),`${same.length} saved companies have this name, and the lead gives no domain to tell them apart.`)};
    }
    const sharing = await this.peopleAt(domainKey);
    // Saved next to the domain's own company, a company has no domain: Orbit keeps one company for each.
    const here = same.filter(company=>sharing.has(company.id) || (owner && !company.domain));
    if (here.length===1) return {company:here[0]!,maybe:[]};
    const maybe = [...same.map(company=>this.named(company)),
      ...companies.filter(company=>sharing.has(company.id) && company.id!==owner?.id && !same.includes(company) && similarCompanyName(name,company.name))
        .map(company=>({id:company.id,name:company.name,why:`A similar name, with people at ${domainKey}.`})),
      ...(owner ? [{id:owner.id,name:owner.name,why:`${similarCompanyName(name,owner.name) ? 'A similar name, and ' : ''}Orbit has ${domainKey} as its domain.`}] : [])];
    return {company:null,...this.unsure(maybe,owner
      ? `Kept apart from ${owner.name}, because the lead names another company. Both use ${domainKey}, which Orbit has as ${owner.name}’s domain, so this company was saved without one.`
      : 'A company with this name is already saved. Orbit cannot tell whether it is the same one, so it kept them apart.')};
  }

  private async unnamed(domainKey:string, owner:SavedCompany):Promise<CompanyMatch> {
    const others = await this.peopleAt(domainKey);
    others.delete(owner.id);
    if (!others.size) return {company:owner,maybe:[]};
    return {company:null,...this.unsure([owner,...others.values()].map(company=>({id:company.id,name:company.name,why:`Has people at ${domainKey}.`})),
      `Several saved companies have people at ${domainKey}, and the lead names none of them, so this person was saved without a company.`)};
  }

  /** A company saved from an address alone is named by its domain, which a given name can only complete. */
  private sameAs(name:string, owner:SavedCompany) {
    return owner.name===owner.domain ? similarCompanyName(name,owner.domain.split('.')[0]!) || sameCompanyName(name,owner.domain.split('.')[0]!)
      : sameCompanyName(name,owner.name);
  }

  private named(company:SavedCompany):MaybeSame {
    return {id:company.id,name:company.name,why:`The same name, ${company.domain ? `with the domain ${company.domain}` : 'with no domain saved'}.`};
  }

  private unsure(maybe:MaybeSame[], apart:string):{maybe:MaybeSame[];apart?:string} {
    return maybe.length ? {maybe:maybe.slice(0,listed),apart} : {maybe};
  }

  private async all() {
    return (await this.db.prepare('SELECT id,name,primary_domain_key AS domain FROM companies').all<SavedCompany>()).results;
  }

  private async peopleAt(domainKey:string) {
    const rows = (await this.db.prepare(`SELECT id,name,primary_domain_key AS domain FROM companies WHERE id IN(
      SELECT company_id FROM contacts WHERE substr(email_key,instr(email_key,'@')+1)=?) ORDER BY created_at,id`).bind(domainKey).all<SavedCompany>()).results;
    return new Map(rows.map(company=>[company.id,company]));
  }
}
