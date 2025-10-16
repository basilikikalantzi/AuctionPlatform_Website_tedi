package gr.auction.eauction.admin;

import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.sql.Timestamp;
import java.util.Map;

@RestController
@RequestMapping("/admin")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {

  private final UserRepository users;

  // List view of users for admin (manage users)
  @GetMapping("/users")
  @Transactional(readOnly = true)
  public Page<UserRowView> listUsers(
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size
  ) {
    return users.findAllByOrderByCreatedAtDesc(PageRequest.of(page, size));
  }

  // User Details
  // Keep "address" for compatibility with frontend,
  // but add country/city from linked Location.
  public record UserDetailsDto(
      Integer id,
      String username,
      String email,
      String firstName,
      String lastName,
      String phone,
      String address,   // from u.getLocation()?.getAddress()
      String country,   // from u.getLocation()?.getCountry()
      String city,      // from u.getLocation()?.getCity()
      String role,
      boolean approved,
      Timestamp createdAt
  ) {}

  @GetMapping("/users/{id}")
  @Transactional(readOnly = true)
  public ResponseEntity<?> getUser(@PathVariable Integer id) {
    var u = users.findById(id).orElse(null);
    if (u == null) return ResponseEntity.notFound().build();

    var loc = u.getLocation(); // can be null (e.g. seller from XML)
    String address = (loc != null ? loc.getAddress() : null);
    String country = (loc != null ? loc.getCountry() : null);
    String city    = (loc != null ? loc.getCity()    : null);

    var dto = new UserDetailsDto(
        u.getId(),
        u.getUsername(),
        u.getEmail(),
        u.getFirstName(),
        u.getLastName(),
        u.getPhone(),
        address,                            // from Location
        country,                            // from Location
        city,                               // from Location
        u.getRole() != null ? u.getRole().name() : "visitor",
        u.isApproved(),
        u.getCreatedAt()
    );
    return ResponseEntity.ok(dto);
  }

  // Update user (approve, role)
  public record UpdateUserReq(Boolean approved, String role) {}

  @PatchMapping("/users/{id}")
  public ResponseEntity<?> updateUser(@PathVariable Integer id, @RequestBody UpdateUserReq body) {
    var targetOpt = users.findById(id);
    if (targetOpt.isEmpty()) return ResponseEntity.notFound().build();
    var target = targetOpt.get();

    // (optionally) block changes to admin & self
    var auth = SecurityContextHolder.getContext().getAuthentication();
    final String actor = (auth != null ? auth.getName() : null);

    if (target.getRole() == UserEntity.Role.admin) {
      return ResponseEntity.status(409).body(Map.of(
          "error","cannot_modify_admin",
          "message","Cannot modify admin user."
      ));
    }
    if (actor != null && actor.equalsIgnoreCase(target.getUsername())) {
      return ResponseEntity.status(409).body(Map.of(
          "error","cannot_modify_self",
          "message","Cannot modify self."
      ));
    }

    if (body.approved() != null) target.setApproved(body.approved());
    if (body.role() != null) {
      try {
        target.setRole(UserEntity.Role.valueOf(body.role().toLowerCase()));
      } catch (IllegalArgumentException e) {
        return ResponseEntity.badRequest().body(Map.of("error","invalid_role"));
      }
    }
    users.save(target);

    return ResponseEntity.ok(Map.of(
        "id", target.getId(),
        "approved", target.isApproved(),
        "role", target.getRole().name()
    ));
  }
}
