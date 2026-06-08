import { useAppState } from "../state/store.js"
import { Alert, AlertTitle, IconButton } from "@mui/material"
import CloseIcon from "@mui/icons-material/Close"

export function ErrorBanner() {
  const { error, setError } = useAppState()

  if (error?.code === "conflict") {
    return null
  }

  if (!error) return null

  return (
    <Alert
      severity="error"
      variant="outlined"
      data-testid="error-banner"
      sx={{
        position: "fixed",
        bottom: 28,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 9999,
        maxWidth: 520,
        width: "calc(100% - 56px)",
        bgcolor: (theme) =>
          theme.palette.mode === "light"
            ? "rgba(255, 255, 255, 0.9)"
            : "rgba(20, 26, 34, 0.9)",
        backdropFilter: "blur(12px)",
        borderColor: (theme) =>
          theme.palette.mode === "light"
            ? "rgba(239, 68, 68, 0.2)"
            : "rgba(239, 68, 68, 0.3)",
        boxShadow: (theme) => theme.shadows[8],
        animation: "slideUp 180ms forwards",
        "& .MuiAlert-message": {
          flex: 1,
          display: "flex",
          flexDirection: "column",
          gap: "4px",
          minWidth: 0,
        },
      }}
      action={
        <IconButton
          size="small"
          onClick={() => setError(null)}
          aria-label="Dismiss error"
          sx={{ mt: "2px" }}
        >
          <CloseIcon sx={{ fontSize: 18 }} />
        </IconButton>
      }
    >
      <AlertTitle
        sx={{
          fontSize: "0.75rem",
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.5px",
          whiteSpace: "nowrap",
          m: 0,
        }}
      >
        Error: {error.code}
      </AlertTitle>
      <span
        style={{
          fontSize: "0.75rem",
          wordBreak: "break-word",
          lineHeight: 1.45,
        }}
      >
        {error.message}
      </span>
    </Alert>
  )
}
