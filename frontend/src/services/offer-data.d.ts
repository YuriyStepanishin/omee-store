export type Offer = {
  legalName:string;
  taxId:string;
  address:string;
  email:string;
  phone:string;
  terms:string;
  version?:string;
  publishedAt?:string;
};
export function publishedOffer(version?:string):Promise<Offer|null>;
