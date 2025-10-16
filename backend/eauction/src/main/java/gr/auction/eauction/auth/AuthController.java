package gr.auction.eauction.auth;

import gr.auction.eauction.auth.dto.RegisterRequest;
import gr.auction.eauction.auth.dto.LoginRequest;
import gr.auction.eauction.auth.dto.LoginResponse;
import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.user.UserRepository;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/auth")
@RequiredArgsConstructor
@Validated
public class AuthController {

  private final AuthService auth;
  private final UserRepository users;

  @PostMapping("/register")
  public ResponseEntity<?> register(@Valid @RequestBody RegisterRequest req) {
    auth.register(req);
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(Map.of("status", "pending_approval"));
  }

  @PostMapping("/login")
  public ResponseEntity<?> login(@Valid @RequestBody LoginRequest req) {
    // If the account is not approved, do not issue JWT
    var uOpt = users.findByUsername(req.username());
    if (uOpt.isPresent() && !uOpt.get().isApproved()) {
      return ResponseEntity.status(HttpStatus.FORBIDDEN)
          .body(Map.of(
              "error", "not_approved",
              "message", "Account pending approval."
          ));
    }

    // Else, proceed with normal login
    LoginResponse token = auth.login(req);
    return ResponseEntity.ok(token);
  }

  // polling endpoint
  // check if a username is approved (for the frontend to poll after registration)
  @GetMapping("/status")
  public Map<String, Object> status(@RequestParam String username) {
    boolean approved = users.findByUsername(username)
        .map(UserEntity::isApproved)
        .orElse(false);
    return Map.of("username", username, "approved", approved);
  }
}
