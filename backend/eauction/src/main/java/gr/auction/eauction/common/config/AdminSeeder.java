package gr.auction.eauction.common.config;

import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.password.PasswordEncoder;

@Configuration
@RequiredArgsConstructor
public class AdminSeeder {

  private final UserRepository users;
  private final PasswordEncoder encoder;

  @Bean
  ApplicationRunner seedAdmin() {
    return args -> {
      String adminUsername = System.getenv().getOrDefault("ADMIN_USERNAME", "admin");
      String adminEmail    = System.getenv().getOrDefault("ADMIN_EMAIL", "admin@example.com");
      String adminPass     = System.getenv().getOrDefault("ADMIN_PASSWORD", "ChangeMe!123");
      
      // create admin user if not exists
      if (users.findByUsername(adminUsername).isEmpty()) {
        UserEntity u = new UserEntity();
        u.setUsername(adminUsername);
        u.setPasswordHash(encoder.encode(adminPass));
        u.setEmail(adminEmail);
        u.setFirstName("System");
        u.setLastName("Administrator");
        u.setApproved(true);
        u.setRole(UserEntity.Role.admin);
        users.save(u);
        System.out.println("[seed] Admin user created: " + adminUsername);
      }
    };
  }
}
