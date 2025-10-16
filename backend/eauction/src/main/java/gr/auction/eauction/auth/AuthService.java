package gr.auction.eauction.auth;

import gr.auction.eauction.auth.dto.LoginRequest;
import gr.auction.eauction.auth.dto.LoginResponse;
import gr.auction.eauction.auth.dto.RegisterRequest;
import gr.auction.eauction.auth.errors.*;
import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.user.UserRepository;

import gr.auction.eauction.location.LocationEntity;
import jakarta.persistence.EntityManager;
import jakarta.persistence.NoResultException;
import jakarta.persistence.PersistenceContext;

import jakarta.validation.ValidationException;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final AuthenticationManager authManager;
    private final JwtService jwt;

    //Use EntityManager so you don't need a new Repository file
    @PersistenceContext
    private EntityManager em;

    @Transactional
    public void register(RegisterRequest req) {
        // 1) Basic DTO-level checks (confirm password etc.)
        if (!req.password().equals(req.confirmPassword())) {
            throw new ValidationException("password_mismatch");
        }

        // 2) Duplicate checks -> throw specific exceptions
        if (users.existsByUsername(req.username())) {
            throw new UsernameAlreadyUsedException();
        }
        if (req.email() != null && !req.email().isBlank() && users.existsByEmail(req.email())) {
            throw new EmailAlreadyUsedException();
        }
        if (req.afm() != null && !req.afm().isBlank() && users.existsByAfm(req.afm())) {
            throw new AfmAlreadyUsedException();
        }

        // 3) Create and persist user
        UserEntity u = new UserEntity();

        UserEntity.Role role = UserEntity.Role.visitor; // default
        String rawRole = req.role(); // can be null

        if (rawRole != null && !rawRole.isBlank()) {
            String r = rawRole.trim().toLowerCase();
            switch (r) {
                case "visitor" -> role = UserEntity.Role.visitor;
                case "seller"  -> role = UserEntity.Role.seller;
                case "bidder"  -> role = UserEntity.Role.bidder;
                // Anything else is considered invalid (including "admin")
                default -> throw new ValidationException("invalid_role");
            }
        }


        u.setUsername(req.username());
        u.setPasswordHash(encoder.encode(req.password())); // BCrypt -> password_hash
        u.setEmail(req.email());
        u.setFirstName(req.firstName());
        u.setLastName(req.lastName());
        u.setPhone(req.phone());
        u.setAfm(req.afm());
        u.setRole(role);
        u.setApproved(false);                 // pending admin approval

        // 3a) If full location details were given, link Location
        String country = trimOrNull(req.country());
        String city    = trimOrNull(req.city());
        String address = trimOrNull(req.address());

        if (hasText(country) && hasText(city) && hasText(address)) {
            LocationEntity loc = findOrCreateLocation(country, city, address);
            u.setLocation(loc); // will set users.location_id
        }
        //else: we leave users.location_id = NULL (desired behavior)
        users.save(u);
        // No return body; controller returns { status: "pending_approval" }
    }

    public LoginResponse login(LoginRequest req) {
        // 1) Verify username/password (throws BadCredentialsException if wrong)
        var authentication = authManager.authenticate(
            new UsernamePasswordAuthenticationToken(req.username(), req.password())
        );
        SecurityContextHolder.getContext().setAuthentication(authentication);

        // 2) Load the user and block if unapproved
        UserEntity u = users.findByUsername(req.username())
            .orElseThrow(() -> new BadCredentialsException("bad_credentials"));

        if (!u.isApproved()) {
            throw new AccountPendingApprovalException();
        }

        // 3) Issue JWT
        String token = jwt.issue(u.getId(), u.getUsername(), u.getRole(), u.isApproved());

        return new LoginResponse(
            token,
            new LoginResponse.UserView(
                u.getId(),
                u.getUsername(),
                u.getRole().name(),     // "visitor", "bidder", ...
                u.isApproved()
            )
        );
    }

    // =========================
    // Helpers
    // =========================

    private static String trimOrNull(String s) {
        return (s == null) ? null : s.trim();
    }

    private static boolean hasText(String s) {
        return s != null && !s.trim().isEmpty();
    }

    // Find or create Location with (country, city, address) and NULL coords (for users).
    // We use EntityManager to avoid a new Repository.
    private LocationEntity findOrCreateLocation(String country, String city, String address) {
        try {
            return em.createQuery("""
                    SELECT l FROM LocationEntity l
                    WHERE l.country = :country AND l.city = :city AND l.address = :address
                      AND l.latitude IS NULL AND l.longitude IS NULL
                    """, LocationEntity.class)
                .setParameter("country", country)
                .setParameter("city", city)
                .setParameter("address", address)
                .setMaxResults(1)
                .getSingleResult();
        } catch (NoResultException nre) {
            LocationEntity l = new LocationEntity();
            l.setCountry(country);
            l.setCity(city);
            l.setAddress(address);
            l.setLatitude(null);
            l.setLongitude(null);
            em.persist(l);
            return l;
        }
    }
}
