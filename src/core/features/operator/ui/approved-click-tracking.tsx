export interface ApprovedClickTrackingDetails {
 clickDisclosure?:string|null;
 clickOrigin?:string|null;
}

export function ApprovedClickTracking({clickDisclosure,clickOrigin}:ApprovedClickTrackingDetails){
 if(!clickDisclosure||!clickOrigin)return <p>Link clicks untracked.</p>;
 return <div style={{overflowWrap:'anywhere'}}>
  <p>Tracked links redirect to the destinations in the approved body.</p>
  <p><strong>Disclosure in email:</strong> {clickDisclosure}</p>
  <p>Privacy notice: {clickOrigin}/mail/click-privacy</p>
 </div>;
}
