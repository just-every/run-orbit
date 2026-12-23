import type {ClosedForm} from '../../forms/closed-forms';

/** NOW's line for a published form that visitors can no longer open: nobody can write in until it is published again. */
export function ClosedFormsLine({forms}:{forms:ClosedForm[]}){
 if(!forms.length)return null;
 return <p className="now-line now-line--review" data-testid="closed-forms"><span>{forms.length===1?`Your form “${forms[0]!.title}” is closed to visitors. Nobody can write in until it is published again.`:`${forms.length} of your published forms are closed to visitors. Nobody can write in until they are published again.`}</span><a href="/app/settings/forms">Open forms</a></p>;
}
