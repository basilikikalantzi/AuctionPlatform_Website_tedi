package gr.auction.eauction.auth;
import gr.auction.eauction.user.UserEntity;
import java.util.Locale;
import java.nio.charset.StandardCharsets;

import java.util.Date;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;

@Service
public class JwtService {

  @Value("${app.jwt.secret}") private String secret;
  @Value("${app.jwt.expiration:7200000}") private long expirationMs; // 2h

  // Accept enum directly
  public String issue(Integer userId, String username, UserEntity.Role role, boolean approved) {
    return issue(userId, username, role.name(), approved); // enum -> "visitor" etc.
  }

  // Keep the String version for flexibility (internal use)
  public String issue(Integer userId, String username, String role, boolean approved) {
    long now = System.currentTimeMillis();
    return Jwts.builder()
        .setSubject(String.valueOf(userId))
        .claim("username", username)
        .claim("role", role.toLowerCase(Locale.ROOT)) // normalize just in case
        .claim("approved", approved)
        .setIssuedAt(new Date(now))
        .setExpiration(new Date(now + expirationMs))
        .signWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)))
        .compact();
  }
}
