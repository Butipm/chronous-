import Button from '../../../../common/components/buttons/Button';
import Dialog from '../../../../common/components/dialog/Dialog';
import { formatDuration } from '../../../../common/utils/time';

interface AddTimeConfirmDialogProps {
  /** Magnitude of the time to remove, or null when there is nothing to confirm */
  removal: number | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function AddTimeConfirmDialog({ removal, onCancel, onConfirm }: AddTimeConfirmDialogProps) {
  return (
    <Dialog
      isOpen={removal !== null}
      onClose={onCancel}
      title='Finish current event?'
      showBackdrop
      showCloseButton
      bodyElements={
        <>
          Removing {formatDuration(removal ?? 0, false)} is more than the time remaining. The current event will finish
          and its end action may run (for example play next).
        </>
      }
      footerElements={
        <>
          <Button variant='ghosted-white' size='large' onClick={onCancel}>
            Cancel
          </Button>
          <Button variant='destructive' size='large' onClick={onConfirm}>
            Remove time
          </Button>
        </>
      }
    />
  );
}
