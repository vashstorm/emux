import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Button,
} from "@mui/material"
import { useAppState } from "../state/store.js"

export function ConfirmDialog() {
  const { confirmDialog, setConfirmDialog } = useAppState()

  const dismiss = () => setConfirmDialog(null)

  return (
    <Dialog
      open={!!confirmDialog}
      onClose={dismiss}
      data-testid="confirm-dialog"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-description"
    >
      {confirmDialog && (
        <>
          <DialogTitle id="confirm-dialog-title">{confirmDialog.title}</DialogTitle>
          <DialogContent>
            <DialogContentText id="confirm-dialog-description">
              {confirmDialog.message}
            </DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button onClick={dismiss} data-testid="confirm-dialog-cancel">
              Cancel
            </Button>
            <Button
              onClick={() => {
                const cb = confirmDialog.onConfirm
                setConfirmDialog(null)
                cb()
              }}
              color={confirmDialog.confirmVariant === "danger" ? "error" : "primary"}
              data-testid="confirm-dialog-confirm"
            >
              {confirmDialog.confirmText}
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  )
}
