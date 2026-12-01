export interface ApprovedClickTrackingDetails {
 clickDisclosure?:string|null;
 clickOrigin?:string|null;
 clickDestinations?:string|null;
}

export function ApprovedClickTracking({clickDisclosure,clickOrigin,clickDestinations}:ApprovedClickTrackingDetails){
 if(!clickDisclosure||!clickOrigin)return <p>Link clicks untracked.</p>;
 const destinations=clickDestinations?JSON.parse(clickDestinations) as string[]:undefined;
 return <div style={{overflowWrap:'anywhere'}}>
  {destinations?<><p>Approved link destinations</p><ul>{destinations.map((destination,index)=><li key={index}>{destination}</li>)}</ul></>:<p>Tracked links redirect to the destinations in the approved body.</p>}
  <p><strong>Disclosure in email:</strong> {clickDisclosure}</p>
  <p>Privacy notice: {clickOrigin}/mail/click-privacy</p>
 </div>;
}
