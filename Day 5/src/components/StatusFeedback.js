import React from "react";

export function StatusFeedback({ isLoading, errorMessage, onClearError, successMessage }) {
  if (isLoading) {
    return (
      <div className="status-feedback loading-state">
        <div className="spinner"></div>
        <span>Verifying schedule & resource availability...</span>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="status-feedback error-state">
        <div className="error-icon">⚠️</div>
        <div className="error-content">
          <strong>Booking Conflict / Validation Error</strong>
          <p>{errorMessage}</p>
        </div>
        {onClearError && (
          <button type="button" className="btn-close" onClick={onClearError}>
            ✕
          </button>
        )}
      </div>
    );
  }

  if (successMessage) {
    return (
      <div className="status-feedback success-state">
        <span>✓ {successMessage}</span>
      </div>
    );
  }

  return null;
}
