package gr.auction.eauction.common.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

    // Unified error schema to work nicely with the frontend (errorMap.ts expects "code")
    public static class ApiError {
        public final String code;
        public final String message;
        public final String path;
        public final Instant timestamp;
        public final Map<String, String> fieldErrors;

        public ApiError(String code, String message, String path, Map<String, String> fieldErrors) {
            this.code = code;
            this.message = message;
            this.path = path;
            this.timestamp = Instant.now();
            this.fieldErrors = (fieldErrors == null || fieldErrors.isEmpty()) ? null : fieldErrors;
        }
    }

    // 1) For ResponseStatusException: we use the reason as `code`
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ApiError> handleRse(ResponseStatusException ex, HttpServletRequest req) {
        HttpStatus status = HttpStatus.resolve(ex.getStatusCode().value());

        // null-safe: don't call isBlank() on possibly null
        String reason = ex.getReason();
        String code = (reason != null && !reason.isBlank())
                ? reason
                : defaultCodeForStatus(status);

        ApiError body = new ApiError(code, status != null ? status.getReasonPhrase() : "Error", req.getRequestURI(), null);
        return ResponseEntity.status(status != null ? status : HttpStatus.INTERNAL_SERVER_ERROR).body(body);
    }


    // 2) Validation in @RequestBody (e.g. @Valid DTO) → 400 + fieldErrors
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiError> handleManve(MethodArgumentNotValidException ex, HttpServletRequest req) {
        Map<String, String> fieldErrors = new HashMap<>();
        ex.getBindingResult().getFieldErrors().forEach(fe -> fieldErrors.put(fe.getField(), fe.getDefaultMessage()));
        ApiError body = new ApiError("validation_error", "Validation failed", req.getRequestURI(), fieldErrors);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(body);
    }

    // 3) Validation in @PathVariable/@RequestParam (ConstraintViolation) → 400
    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiError> handleCve(ConstraintViolationException ex, HttpServletRequest req) {
        Map<String, String> fieldErrors = new HashMap<>();
        for (ConstraintViolation<?> v : ex.getConstraintViolations()) {
            // key e.g. "amount" (last part of the propertyPath)
            String key = v.getPropertyPath() == null ? "param" : v.getPropertyPath().toString();
            int dot = key.lastIndexOf('.');
            if (dot >= 0 && dot + 1 < key.length()) key = key.substring(dot + 1);
            fieldErrors.put(key, v.getMessage());
        }
        ApiError body = new ApiError("validation_error", "Validation failed", req.getRequestURI(), fieldErrors);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(body);
    }

    // 4) AccessDenied -> 403 (useful when you will allow only BIDDER/ADMIN roles for bids)
    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ApiError> handleAde(AccessDeniedException ex, HttpServletRequest req) {
        ApiError body = new ApiError("access_denied", "Access is denied", req.getRequestURI(), null);
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(body);
    }

    // 5) Last line of defense → 500, so that the frontend always gets "code"
    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiError> handleAll(Exception ex, HttpServletRequest req) {
        ApiError body = new ApiError("internal_error",
                "Something went wrong. Please try again.",
                req.getRequestURI(), null);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(body);
    }


    private String defaultCodeForStatus(HttpStatus status) {
        if (status == null) return "unknown_error";
        return switch (status) {
            case BAD_REQUEST -> "bad_request";
            case UNAUTHORIZED -> "unauthorized";
            case FORBIDDEN -> "forbidden";
            case NOT_FOUND -> "not_found";
            case METHOD_NOT_ALLOWED -> "method_not_allowed";
            case CONFLICT -> "conflict";
            default -> "error_" + status.value();
        };
    }
}
