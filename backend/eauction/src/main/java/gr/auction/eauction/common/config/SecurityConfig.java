package gr.auction.eauction.common.config;

import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.user.UserRepository;
import io.jsonwebtoken.security.Keys;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;

import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;

import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;

import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetailsService;

import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.beans.factory.annotation.Value;

import java.time.Instant;
import java.util.List;
import java.util.Locale;

import javax.crypto.SecretKey;

@Configuration
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final UserRepository users;

    // ---- USERS / PASSWORDS ----
    @Bean
    public UserDetailsService userDetailsService() {
        return username -> {
            UserEntity u = users.findByUsername(username)
                .orElseThrow(() -> new org.springframework.security.core.userdetails.UsernameNotFoundException("user_not_found"));

            String roleName = "ROLE_" + u.getRole().name().toUpperCase(Locale.ROOT);

            return org.springframework.security.core.userdetails.User
                .withUsername(u.getUsername())
                .password(u.getPasswordHash())   // bcrypt from DB
                .authorities(new SimpleGrantedAuthority(roleName))
                .accountLocked(false)
                .disabled(false)
                .build();
        };
    }

    @Bean
    public PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(); }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager(); // Boot will set up DaoAuthenticationProvider on its own 
    }

    // ---- CORS for Vite (http://localhost:5173) ----
    @Bean
    CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration cfg = new CorsConfiguration();
        cfg.setAllowedOriginPatterns(List.of( "https://localhost:*"));
        cfg.setAllowedMethods(List.of("GET","POST","PUT","PATCH","DELETE","OPTIONS"));
        cfg.setAllowedHeaders(List.of("*"));
        cfg.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", cfg);
        return source;
    }

    // Json response for 401/403 (so the client gets a clean message)
    @Bean
    AuthenticationEntryPoint restAuthenticationEntryPoint() {
        return (req, res, ex) -> {
            res.setStatus(HttpStatus.UNAUTHORIZED.value());
            res.setContentType("application/json;charset=UTF-8");
            res.getWriter().write("""
              {"status":401,"error":"UNAUTHORIZED","message":"Απαιτείται σύνδεση.","path":"%s","timestamp":"%s"}
            """.formatted(req.getRequestURI(), Instant.now().toString()));
        };
    }

    @Bean
    AccessDeniedHandler restAccessDeniedHandler() {
        return (req, res, ex) -> {
            res.setStatus(HttpStatus.FORBIDDEN.value());
            res.setContentType("application/json;charset=UTF-8");
            res.getWriter().write("""
              {"status":403,"error":"ACCESS_DENIED","message":"Δεν έχεις δικαιώματα για αυτή την ενέργεια.","path":"%s","timestamp":"%s"}
            """.formatted(req.getRequestURI(), Instant.now().toString()));
        };
    }

    // Main security filter chain
    @Value("${app.jwt.secret}")
    private String jwtSecret;

    @Bean
    SecretKey jwtKey() {
    // Attention: the secret must be 32+ bytes for HS256
    return Keys.hmacShaKeyFor(jwtSecret.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, JwtAuthFilter jwtFilter) throws Exception {
    return http
        // basics
        .csrf(csrf -> csrf.disable())
        .cors(c -> c.configurationSource(corsConfigurationSource()))
        .headers(h -> h.frameOptions(frame -> frame.sameOrigin()))
        .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))

        // access rules
        .authorizeHttpRequests(auth -> auth
            // preflight
            .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()

            // health
            .requestMatchers("/health", "/actuator/health").permitAll()

            // AUTH open
            .requestMatchers(HttpMethod.POST, "/auth/register", "/auth/login").permitAll()
            .requestMatchers("/auth/**").permitAll()
            .requestMatchers("/api/auth/**").permitAll()

            // public uploads (e.g. auction images)
            .requestMatchers(HttpMethod.GET, "/uploads/**").permitAll()

            .requestMatchers(HttpMethod.GET,
                    "/api/recommendations/eval-to-csv",
                    "/api/recommendations/eval-to-txt"
                ).permitAll()

            .requestMatchers(HttpMethod.GET, "/api/auctions/won").hasAnyRole("BIDDER","ADMIN")
            // All GET of auctions (details, lists, etc.)
            .requestMatchers(HttpMethod.GET, "/api/auctions/**").permitAll()

            // admin-only
            .requestMatchers("/admin/**").hasRole("ADMIN")
            .requestMatchers(HttpMethod.POST, "/api/auctions/*/bids").hasAnyRole("BIDDER","ADMIN")

            // All other requests -> authenticated
            .anyRequest().authenticated()
        )


        // custom 401/403 JSON
        .exceptionHandling(ex -> ex
            .authenticationEntryPoint(restAuthenticationEntryPoint())
            .accessDeniedHandler(restAccessDeniedHandler())
        )

        // JWT filter BEFORE UsernamePasswordAuthenticationFilter
        .addFilterBefore(jwtFilter, UsernamePasswordAuthenticationFilter.class)

        .build();
    }

}
