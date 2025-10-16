package gr.auction.eauction.recommend;

import gr.auction.eauction.auctions.entity.AuctionEntity;
import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.user.UserRepository;
import gr.auction.eauction.visit.VisitService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import jakarta.servlet.http.HttpServletRequest;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Collectors;

// Controller for recommendation-related API endpoints
@RestController
@RequestMapping("/api/recommendations")
@RequiredArgsConstructor
public class RecommendationController {

  // Service for generating recommendations
  private final RecommendationService svc;
  // User repository for authentication
  private final UserRepository users;
  // Service for tracking user visits
  private final VisitService visitService;
  // Evaluator for recommender metrics and exports
  private final RecommenderEvaluator evaluator;

  // DTO for summary of recommended auction
  public record RecSummaryDto(
    Integer id, String title, BigDecimal currentPrice, BigDecimal buyPrice, List<String> categories
  ) { }

  // Returns the currently authenticated user
  private UserEntity me() {
    var auth = SecurityContextHolder.getContext().getAuthentication();
    if (auth == null || auth.getName() == null) {
      throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not logged in");
    }
    return users.findByUsername(auth.getName())
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not logged in"));
  }

  // Returns personalized recommendations for the logged-in user
  @GetMapping("/mine")
  @PreAuthorize("isAuthenticated()")
  public List<RecSummaryDto> mine(@RequestParam(defaultValue = "8") int size) {
    var user = me();
    int n = Math.max(1, Math.min(size, 24));
    List<AuctionEntity> items = svc.recommendFor(user, n);
    return items.stream().map(a -> {
      var cats = (a.getCategories() == null) ? List.<String>of()
          : a.getCategories().stream().map(c -> c.getName()).collect(Collectors.toList());
      return new RecSummaryDto(a.getId(), a.getTitle(), a.getCurrentPrice(), a.getBuyPrice(), cats);
    }).toList();
  }

  // Endpoint to export evaluation metrics to CSV
  @GetMapping("/eval-to-csv")
  public ResponseEntity<String> evalToCsv(
      @RequestParam(defaultValue = "0.2") double testRatio,
      @RequestParam(defaultValue = "10") int k
  ) {
    Path out = evaluator.evaluateAndWriteCsv(testRatio, k, null);
    return ResponseEntity.ok("CSV created at: " + out.toAbsolutePath());
  }

  // Endpoint to export evaluation metrics to formatted TXT
  @GetMapping("/eval-to-txt")
  public ResponseEntity<String> evalToTxt(
      @RequestParam(defaultValue = "0.2") double testRatio,
      @RequestParam(defaultValue = "10") int k,
      @RequestParam(defaultValue = "false") boolean restrictToActive
  ) {
    Path out = evaluator.evaluateAndWritePrettyTxt(testRatio, k, null, restrictToActive);
    return ResponseEntity.ok("TXT created at: " + out.toAbsolutePath());
  }


  // Tracks a user viewing an auction (for recommendations)
  @PostMapping("/track-view/{auctionId}")
  @PreAuthorize("isAuthenticated()")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void trackView(@PathVariable("auctionId") Integer auctionId, HttpServletRequest request) {
    var user = me();
    String sessionId = (request.getSession(false) != null) ? request.getSession(false).getId() : null;
    String userAgent = request.getHeader("User-Agent");
    String ip = extractClientIp(request);
    visitService.recordView(user.getId(), auctionId, sessionId, userAgent, ip, java.time.Duration.ofMinutes(2));
  }

  // Helper to extract client IP address from request headers
  private static String extractClientIp(HttpServletRequest req) {
    String xff = req.getHeader("X-Forwarded-For");
    if (xff != null && !xff.isBlank()) {
      int comma = xff.indexOf(',');
      return (comma > 0) ? xff.substring(0, comma).trim() : xff.trim();
    }
    String realIp = req.getHeader("X-Real-IP");
    if (realIp != null && !realIp.isBlank()) return realIp.trim();
    return req.getRemoteAddr();
  }
}
