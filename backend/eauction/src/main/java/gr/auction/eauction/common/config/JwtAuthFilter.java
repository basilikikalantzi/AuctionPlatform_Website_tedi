package gr.auction.eauction.common.config;

import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.user.UserRepository;
import io.jsonwebtoken.Jwts;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.crypto.SecretKey;
import java.io.IOException;
import java.util.List;
import java.util.Locale;

@Component
@RequiredArgsConstructor
public class JwtAuthFilter extends OncePerRequestFilter {

  private final UserRepository users;
  private final SecretKey jwtKey;

  @Override
  protected void doFilterInternal(
      @NonNull HttpServletRequest request,
      @NonNull HttpServletResponse response,
      @NonNull FilterChain filterChain
  ) throws ServletException, IOException {

    final String path = request.getRequestURI();
    final String auth = request.getHeader(HttpHeaders.AUTHORIZATION);

    if (auth != null && auth.startsWith("Bearer ")) {
      final String token = auth.substring(7);
      try {
        // jjwt 0.11.x
        var parser = Jwts.parserBuilder().setSigningKey(jwtKey).build();
        var claims = parser.parseClaimsJws(token).getBody();

        String username = claims.get("username", String.class);
        if (username == null) username = claims.getSubject();

        var opt = users.findByUsername(username);
        if (opt.isPresent()) {
          var u = opt.get();

          // If admin, always allow (don't block admin)
          if (u.getRole() == UserEntity.Role.admin) {
            var adminAuth = new UsernamePasswordAuthenticationToken(
                u.getUsername(),
                null,
                List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))
            );
            SecurityContextHolder.getContext().setAuthentication(adminAuth);
          } else if (!u.isApproved()) {
            // Unapproved: only allow /auth/** (logout etc.), otherwise 403 + STOP
            if (!path.startsWith("/auth")) {
              writeForbidden(response,
                  "not_approved",
                  "Your account is not approved yet.");
              return; // DO NOT CONTINUE
            }
            // for /auth/** we do not set authentication
          } else {
            // Approved non-admin: create Authentication based on role from DB
            String roleUpper = (u.getRole() != null ? u.getRole().name() : "visitor")
                .toUpperCase(Locale.ROOT);
            var authToken = new UsernamePasswordAuthenticationToken(
                u.getUsername(),
                null,
                List.of(new SimpleGrantedAuthority("ROLE_" + roleUpper))
            );
            SecurityContextHolder.getContext().setAuthentication(authToken);
          }
        }
        // unknown user -> remains anonymous
      } catch (Exception ignored) {
        // invalid/expired token -> remains anonymous, will be blocked by access rules
      }
    }

    filterChain.doFilter(request, response);
  }

  private static void writeForbidden(HttpServletResponse res, String error, String msg) throws IOException {
    res.setStatus(HttpStatus.FORBIDDEN.value());
    res.setContentType("application/json;charset=UTF-8");
    res.getWriter().write(("""
      {"status":403,"error":"%s","message":"%s"}
    """).formatted(escapeJson(error), escapeJson(msg)));
    res.flushBuffer();
  }

  private static String escapeJson(String s) {
    return s == null ? "" : s.replace("\"", "\\\"");
  }
}
