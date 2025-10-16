package gr.auction.eauction.recommend;

import gr.auction.eauction.auctions.entity.AuctionEntity;
import gr.auction.eauction.auctions.repository.AuctionRepository;
import gr.auction.eauction.bid.BidEntity;
import gr.auction.eauction.bid.BidRepository;
import gr.auction.eauction.category.CategoryEntity;
import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.user.UserRepository;
import gr.auction.eauction.visit.AuctionVisitEntity;
import gr.auction.eauction.visit.AuctionVisitRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class RecommendationService {

  private final UserRepository users;
  private final AuctionRepository auctions;
  private final BidRepository bids;
  private final AuctionVisitRepository visits;

  // MF params
  static final int    K      = 32;
  static final double LR     = 0.07;
  static final double REG    = 0.0005;
  static final int    EPOCHS = 60;

  // weights / decay
  static final double W_VIEW       = 2.0;
  static final double W_BID        = 8.0;
  static final double DECAY_LAMBDA = 0.05; // ~14 days half-life

  // popularity horizon
  static final int POPULARITY_DAYS = 30;

  private static int normalizeTopN(int topN) { return (topN <= 0) ? 12 : topN; }

  @Transactional(readOnly = true)
  public List<AuctionEntity> recommendFor(UserEntity user, int topN) {
    final Instant now = Instant.now();
    final int n = normalizeTopN(topN);

  // Candidates: only active auctions
    List<AuctionEntity> allAuctions = auctions.findAll();
    List<AuctionEntity> candidateList = allAuctions.stream()
        .filter(a -> a.getStarted() != null && a.getEnds() != null)
        .filter(a -> isActive(a, now))
        .toList();
    if (candidateList.isEmpty()) return List.of();

    // user index maps
    List<UserEntity> allUsers = new ArrayList<>(users.findAll());
    Map<Integer, Integer> uToIdx = new HashMap<>(allUsers.size() * 2);
    for (int i = 0; i < allUsers.size(); i++) uToIdx.put(allUsers.get(i).getId(), i);

    Map<Long, Integer> iToIdx = new HashMap<>(allAuctions.size() * 2);
    for (int i = 0; i < allAuctions.size(); i++) iToIdx.put(auctionId(allAuctions.get(i)), i);

  // Cold/warm start detection
    long userBidCount  = safeCountBids(user.getId());
    long userViewCount = safeCountViews(user.getId());
    boolean coldStart  = (userBidCount + userViewCount) == 0;

    if (coldStart) {
      return coldStartFallback(candidateList, n, now, user);
    }

  // Build interactions
    List<Interaction> interactions = new ArrayList<>();

    Integer uIndex = uToIdx.get(user.getId());
    if (uIndex == null) {
      uIndex = allUsers.size();
      uToIdx.put(user.getId(), uIndex);
      allUsers.add(user);
    }

  // Add bids
    List<BidEntity> allBids = bids.findAll();
    for (BidEntity b : allBids) {
      Integer ui = (b.getBidder() == null) ? null : uToIdx.get(b.getBidder().getId());
      Long aid   = (b.getAuction() == null) ? null : auctionId(b.getAuction());
      if (ui == null || aid == null) continue;
      Integer ii = iToIdx.get(aid);
      if (ii == null) continue;

      Instant ts = (b.getTime() != null)
          ? b.getTime().atZone(ZoneId.systemDefault()).toInstant()
          : now;
      long ageDays = Math.max(0, Duration.between(ts, now).toDays());
      double weight = W_BID * Math.exp(-DECAY_LAMBDA * ageDays);
      interactions.add(new Interaction(ui, ii, 1.0, weight));
    }

  // Add views
    for (UserEntity u : allUsers) {
      List<AuctionVisitEntity> vList = visits.findAllByUserId(u.getId());
      if (vList == null || vList.isEmpty()) continue;

      Map<Long, Integer> viewCnt = new HashMap<>();
      Map<Long, Instant> lastTs  = new HashMap<>();
      for (AuctionVisitEntity v : vList) {
        Long aucIdObj = v.getAuctionId();
        if (aucIdObj == null) continue;
        long aid = aucIdObj;
        viewCnt.merge(aid, 1, Integer::sum);
        Instant ts = (v.getViewedAt() != null) ? v.getViewedAt() : now;
        lastTs.merge(aid, ts, (a,b) -> a.isAfter(b) ? a : b);
      }
      int maxViews = viewCnt.values().stream().mapToInt(x -> x).max().orElse(1);

      Integer ui = uToIdx.get(u.getId());
      if (ui == null) continue;

      for (var e : viewCnt.entrySet()) {
        Integer ii = iToIdx.get(e.getKey());
        if (ii == null) continue;

        Instant ts = lastTs.getOrDefault(e.getKey(), now);
        long ageDays = Math.max(0, Duration.between(ts, now).toDays());
        double recency = Math.exp(-DECAY_LAMBDA * ageDays);
        double freq = e.getValue() / (double) maxViews;

        double weight = (W_VIEW * (1.0 + Math.log1p(freq))) * recency;
        interactions.add(new Interaction(ui, ii, 1.0, weight));
      }
    }

  // Popularity fallback if there are no interactions
    if (interactions.isEmpty()) return purePopularity(candidateList, n, now);

  // Train matrix factorization model
    MatrixFactorization mf = new MatrixFactorization(
        allUsers.size(), allAuctions.size(), K, LR, REG, EPOCHS);
    mf.fit(interactions);

  // Exclude seen auctions and user's own auctions
    Set<Long> seenAuctionIds = new HashSet<>();
    List<AuctionVisitEntity> myViews = visits.findAllByUserId(user.getId());
    if (myViews != null) for (AuctionVisitEntity v : myViews) {
      if (v.getAuctionId() != null) seenAuctionIds.add(v.getAuctionId());
    }
    for (BidEntity b : allBids) {
      if (b.getBidder() != null && Objects.equals(b.getBidder().getId(), user.getId()) && b.getAuction() != null) {
        seenAuctionIds.add(auctionId(b.getAuction()));
      }
    }
    final int uIdxSafe = uIndex;

  // Category affinity calculation
    Map<String, Double> userCatAffinity = new HashMap<>();
    final Instant nowLocal = now;

    if (myViews != null && !myViews.isEmpty()) {
      Map<Long, AuctionEntity> byId = allAuctions.stream()
          .collect(Collectors.toMap(RecommendationService::auctionId, a -> a, (x,y)->x));
      for (AuctionVisitEntity v : myViews) {
        if (v.getAuctionId() == null) continue;
        AuctionEntity a = byId.get(v.getAuctionId());
        if (a == null || a.getCategories() == null) continue;
        Instant ts = (v.getViewedAt() != null) ? v.getViewedAt() : nowLocal;
        long ageDays = Math.max(0, Duration.between(ts, nowLocal).toDays());
        double w = W_VIEW * Math.exp(-DECAY_LAMBDA * ageDays);
        for (CategoryEntity c : a.getCategories()) {
          String name = safeCatName(c);
          if (name != null) userCatAffinity.merge(name, w, Double::sum);
        }
      }
    }
    for (BidEntity b : allBids) {
      if (b.getBidder() != null && Objects.equals(b.getBidder().getId(), user.getId()) && b.getAuction() != null) {
        AuctionEntity a = b.getAuction();
        if (a.getCategories() == null) continue;
        Instant ts = (b.getTime() != null)
            ? b.getTime().atZone(ZoneId.systemDefault()).toInstant()
            : nowLocal;
        long ageDays = Math.max(0, Duration.between(ts, nowLocal).toDays());
        double w = W_BID * Math.exp(-DECAY_LAMBDA * ageDays);
        for (CategoryEntity c : a.getCategories()) {
          String name = safeCatName(c);
          if (name != null) userCatAffinity.merge(name, w, Double::sum);
        }
      }
    }
    double maxAff = userCatAffinity.values().stream().mapToDouble(x -> x).max().orElse(0.0);

  // Light online adaptation (recent views/bids)
    LinkedHashSet<Integer> posSet = new LinkedHashSet<>();
    if (myViews != null) {
      myViews.stream()
          .sorted(Comparator.comparing(AuctionVisitEntity::getViewedAt,
              Comparator.nullsLast(Comparator.naturalOrder())).reversed())
          .limit(8)
          .forEach(v -> {
            Integer ii = v.getAuctionId() == null ? null : iToIdx.get(v.getAuctionId());
            if (ii != null) posSet.add(ii);
          });
    }
    for (BidEntity b : allBids) {
      if (b.getBidder() != null && Objects.equals(b.getBidder().getId(), user.getId()) && b.getAuction() != null) {
        Integer ii = iToIdx.get(auctionId(b.getAuction()));
        if (ii != null) posSet.add(ii);
      }
    }
    int[] posArr = posSet.stream().limit(12).mapToInt(Integer::intValue).toArray();

    Set<Integer> seenIdx = new HashSet<>();
    for (Long aid : seenAuctionIds) {
      Integer ii = iToIdx.get(aid);
      if (ii != null) seenIdx.add(ii);
    }

    Random r = new Random(42);
    List<Integer> neg = new ArrayList<>();
    for (int t = 0; t < posArr.length * 3 && t < candidateList.size() * 2; t++) {
      AuctionEntity a = candidateList.get(r.nextInt(candidateList.size()));
      long aid = auctionId(a);
      if (seenAuctionIds.contains(aid)) continue;
      Integer ii = iToIdx.get(aid);
      if (ii != null) neg.add(ii);
    }
    int[] negArr = neg.stream().distinct().limit(48).mapToInt(Integer::intValue).toArray();

    if (posArr.length > 0) {
      mf.adaptUserWithNegatives(uIdxSafe, posArr, negArr, 2.0, 0.2, 20);
    }

  // Score and select recommendations
    record Sc(long aid, double s) {}
    List<Sc> scores = new ArrayList<>(candidateList.size());

    for (AuctionEntity a : candidateList) {
      if (a.getSeller() != null && Objects.equals(a.getSeller().getId(), user.getId())) continue;
      long aid = auctionId(a);
      if (seenAuctionIds.contains(aid)) continue;

      Integer iIdx = iToIdx.get(aid);
      if (iIdx == null) continue;

      double mfScore = mf.predict(uIdxSafe, iIdx);

      double catBoost = 0.0;
      if (a.getCategories() != null && maxAff > 0.0) {
        double sum = 0.0;
        for (CategoryEntity c : a.getCategories()) {
          String name = safeCatName(c);
          if (name != null) sum += userCatAffinity.getOrDefault(name, 0.0);
        }
        catBoost = Math.min(1.0, sum / (maxAff * Math.max(1, a.getCategories().size())));
      }

      double finalScore = 0.6 * mfScore + 0.7 * catBoost;
      scores.add(new Sc(aid, finalScore));
    }
    if (scores.isEmpty()) {
      // If for some reason no scores were produced (e.g. all auctions are seen), return popularity/random fallback
      List<AuctionEntity> pop = purePopularity(candidateList, n, now);
      if (!pop.isEmpty()) return pop;
      List<AuctionEntity> shuffled = new ArrayList<>(candidateList);
      Collections.shuffle(shuffled);
      return shuffled.stream().limit(n).toList();
    }

    Set<Long> topIds = scores.stream()
        .sorted(Comparator.comparingDouble((Sc x) -> x.s).reversed())
        .limit(n)
        .map(sc -> sc.aid)
        .collect(Collectors.toCollection(LinkedHashSet::new));

    return candidateList.stream()
        .filter(a -> topIds.contains(auctionId(a)))
        .limit(n)
        .toList();
  }

  // ---------------- Helpers ----------------

  private static long auctionId(AuctionEntity a) {
    Number n = (Number) a.getId();
    return n.longValue();
  }

  private static String safeCatName(CategoryEntity c) {
    if (c == null) return null;
    String n = c.getName();
    if (n == null) return null;
    n = n.trim();
    return n.isEmpty() ? null : n;
  }

  private static boolean isActive(AuctionEntity a, Instant now) {
  // If the fields are Instant, this works. If they are LocalDateTime, it is converted to system zone.
    Instant start = toInstant(a.getStarted());
    Instant end   = toInstant(a.getEnds());
    if (start == null || end == null) return false;
    return !start.isAfter(now) && end.isAfter(now);
  }

  private static Instant toInstant(Object t) {
    if (t == null) return null;
    if (t instanceof Instant i) return i;
    if (t instanceof LocalDateTime ldt) return ldt.atZone(ZoneId.systemDefault()).toInstant();
    if (t instanceof ZonedDateTime zdt) return zdt.toInstant();
    if (t instanceof OffsetDateTime odt) return odt.toInstant();
    if (t instanceof Date d) return d.toInstant();
  // Fallback: unknown type – consider invalid
    return null;
  }

  // Cold-start: recently popular + category bonus, with guaranteed random fallback
  private List<AuctionEntity> coldStartFallback(List<AuctionEntity> candidates, int topN, Instant now, UserEntity user) {
    int n = normalizeTopN(topN);
    Instant cutoff = now.minus(Duration.ofDays(POPULARITY_DAYS));
    Map<Long, Double> recentBidPop = new HashMap<>();

    for (BidEntity b : bids.findAll()) {
      if (b.getAuction() == null) continue;
      Instant bidTs = (b.getTime() != null)
          ? b.getTime().atZone(ZoneId.systemDefault()).toInstant()
          : now;
      if (bidTs.isBefore(cutoff)) continue;

      long aid = auctionId(b.getAuction());
      long ageDays = Math.max(0, Duration.between(bidTs, now).toDays());
      double w = Math.exp(-DECAY_LAMBDA * ageDays);
      recentBidPop.merge(aid, w, Double::sum);
    }

    // Try to find a recent category from any trace
    String recentCat = null;
    List<AuctionVisitEntity> early = visits.findAllByUserId(user.getId());
    if (early != null && !early.isEmpty()) {
      AuctionVisitEntity lastView = early.stream()
          .max(Comparator.comparing(AuctionVisitEntity::getViewedAt,
              Comparator.nullsLast(Comparator.naturalOrder()))).orElse(null);
      if (lastView != null && lastView.getAuctionId() != null) {
        long lastAid = lastView.getAuctionId();
        for (AuctionEntity ax : candidates) {
          if (auctionId(ax) == lastAid && ax.getCategories() != null) {
            for (CategoryEntity c : ax.getCategories()) {
              String ncat = safeCatName(c);
              if (ncat != null) { recentCat = ncat; break; }
            }
          }
          if (recentCat != null) break;
        }
      }
    }
    final String recentCatFinal = recentCat;

    List<AuctionEntity> out = candidates.stream()
        // Keep self-exclusion, but if it "dries up" we fall back to random below
        .filter(a -> a.getSeller() == null || !Objects.equals(a.getSeller().getId(), user.getId()))
        .sorted(Comparator.comparingDouble((AuctionEntity a) -> {
          long aid = auctionId(a);
          double base = recentBidPop.getOrDefault(aid, 0.0);
          double bonus = 0.0;
          if (recentCatFinal != null && a.getCategories() != null) {
            for (CategoryEntity c : a.getCategories()) {
              String ncat = safeCatName(c);
              if (ncat != null && ncat.equalsIgnoreCase(recentCatFinal)) { bonus = 0.5; break; }
            }
          }
          return base + bonus;
        }).reversed())
        .limit(n)
        .toList();

    if (!out.isEmpty()) return out;

    // Fallback 2: pure popularity (without self-exclusion) if there are not enough bids
    List<AuctionEntity> pop = candidates.stream()
        .sorted(Comparator.comparingDouble((AuctionEntity a) ->
            recentBidPop.getOrDefault(auctionId(a), 0.0)).reversed())
        .limit(n)
        .toList();
    if (!pop.isEmpty()) return pop;

    // Fallback 3: random from ALL candidates
    List<AuctionEntity> shuffled = new ArrayList<>(candidates);
    Collections.shuffle(shuffled);
    return shuffled.stream().limit(n).toList();
  }

  // Pure popularity with guaranteed random fallback if there are not enough signals
  private List<AuctionEntity> purePopularity(List<AuctionEntity> candidates, int topN, Instant now) {
    int n = normalizeTopN(topN);
    Map<Long, Double> recentBidPop = new HashMap<>();
    for (BidEntity b : bids.findAll()) {
      if (b.getAuction() == null) continue;
      long aid = auctionId(b.getAuction());
      Instant bidTs = (b.getTime() != null)
          ? b.getTime().atZone(ZoneId.systemDefault()).toInstant()
          : now;
      long ageDays = Math.max(0, Duration.between(bidTs, now).toDays());
      double w = Math.exp(-DECAY_LAMBDA * ageDays);
      recentBidPop.merge(aid, w, Double::sum);
    }

    List<AuctionEntity> out = candidates.stream()
        .sorted(Comparator.comparingDouble((AuctionEntity a) ->
            recentBidPop.getOrDefault(auctionId(a), 0.0)).reversed())
        .limit(n)
        .toList();
    if (!out.isEmpty()) return out;

    List<AuctionEntity> shuffled = new ArrayList<>(candidates);
    Collections.shuffle(shuffled);
    return shuffled.stream().limit(n).toList();
  }

  private long safeCountBids(Integer userId) {
    try { return bids.countByBidderId(userId); }
    catch (Throwable ignore) {
      long c = 0L;
      for (BidEntity b : bids.findAll())
        if (b.getBidder() != null && Objects.equals(b.getBidder().getId(), userId)) c++;
      return c;
    }
  }

  private long safeCountViews(Integer userId) {
    try { return visits.countByUserId(userId); }
    catch (Throwable ignore) {
      List<AuctionVisitEntity> v = visits.findAllByUserId(userId);
      return (v == null) ? 0L : v.size();
    }
  }
}
