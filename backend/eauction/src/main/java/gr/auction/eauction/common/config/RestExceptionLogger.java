package gr.auction.eauction.common.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Map;

@ControllerAdvice
public class RestExceptionLogger {
  private static final Logger log = LoggerFactory.getLogger(RestExceptionLogger.class);

  @ExceptionHandler(ResponseStatusException.class)
  public ResponseEntity<Map<String,Object>> handleRse(ResponseStatusException ex) {
    // we do not log stacktrace for "expected" 404/403/400
    Map<String,Object> body = Map.of(
        "status", ex.getStatusCode().value(),
        "error", ex.getStatusCode().toString(),

        "message", ex.getReason(),
        "timestamp", Instant.now().toString()
    );
    return ResponseEntity.status(ex.getStatusCode()).body(body);
  }

  @ExceptionHandler(Exception.class)
  public ResponseEntity<Map<String,Object>> handleAny(Exception ex) {
    // It LOGS full stacktrace for debugging and sends 500 with message
    log.error("Unhandled error", ex);
    Map<String,Object> body = Map.of(
        "status", 500,
        "error", "INTERNAL_SERVER_ERROR",
        "message", ex.getMessage(),
        "timestamp", Instant.now().toString()
    );
    return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(body);
  }
}
