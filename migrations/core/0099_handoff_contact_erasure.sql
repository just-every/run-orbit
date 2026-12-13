-- A merge transfers custody. Erasure removes the person's own reserved work
-- and legacy handoffs whose only known contact is that person.
DROP TRIGGER delegation_contact_erased;

CREATE TRIGGER delegation_contact_erased BEFORE DELETE ON contacts
WHEN NOT EXISTS(SELECT 1 FROM record_merge_claims WHERE record_type='contact' AND retired_id=OLD.id)
BEGIN
  DELETE FROM timeline_entries WHERE source='orbit-handoff'
    AND json_extract(payload_json,'$.handoffId') IN (
      SELECT h.id FROM handoff_tasks h
      LEFT JOIN prospect_reserved_acts a ON a.handoff_id=h.id
      WHERE a.contact_id=OLD.id OR (
        a.handoff_id IS NULL
        AND (EXISTS(SELECT 1 FROM handoff_contacts hc WHERE hc.handoff_id=h.id AND hc.contact_id=OLD.id)
          OR EXISTS(SELECT 1 FROM opportunity_contacts oc WHERE oc.opportunity_id=h.opportunity_id AND oc.contact_id=OLD.id))
        AND NOT EXISTS(SELECT 1 FROM handoff_contacts hc WHERE hc.handoff_id=h.id AND hc.contact_id<>OLD.id)
        AND NOT EXISTS(SELECT 1 FROM opportunity_contacts oc WHERE oc.opportunity_id=h.opportunity_id AND oc.contact_id<>OLD.id)
      )
    );
  DELETE FROM handoff_tasks WHERE id IN (
    SELECT h.id FROM handoff_tasks h
    LEFT JOIN prospect_reserved_acts a ON a.handoff_id=h.id
    WHERE a.contact_id=OLD.id OR (
      a.handoff_id IS NULL
      AND (EXISTS(SELECT 1 FROM handoff_contacts hc WHERE hc.handoff_id=h.id AND hc.contact_id=OLD.id)
        OR EXISTS(SELECT 1 FROM opportunity_contacts oc WHERE oc.opportunity_id=h.opportunity_id AND oc.contact_id=OLD.id))
      AND NOT EXISTS(SELECT 1 FROM handoff_contacts hc WHERE hc.handoff_id=h.id AND hc.contact_id<>OLD.id)
      AND NOT EXISTS(SELECT 1 FROM opportunity_contacts oc WHERE oc.opportunity_id=h.opportunity_id AND oc.contact_id<>OLD.id)
    )
  );
END;
