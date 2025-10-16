package gr.auction.eauction.recommend;

import gr.auction.eauction.auctions.entity.AuctionEntity;
import gr.auction.eauction.auctions.repository.AuctionRepository;
import gr.auction.eauction.bid.BidEntity;
import gr.auction.eauction.bid.BidRepository;
import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.user.UserRepository;
import gr.auction.eauction.visit.AuctionVisitEntity;
import gr.auction.eauction.visit.AuctionVisitRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.DecimalFormatSymbols;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;

@Service
@RequiredArgsConstructor
public class RecommenderEvaluator {

  private final UserRepository users;
  private final AuctionRepository auctions;
  private final BidRepository bids;
  private final AuctionVisitRepository visits;

  // Represents a single user-item interaction, with timestamp and weight
  private static record Ix(int u, int i, double r, double w, Instant ts) {}

  // Matrix Factorization parameters
  private static final int    FACTORS      = 32;
  private static final double LR           = 0.07;
  private static final double REG          = 0.0005;
  private static final int    EPOCHS       = 60;

  // Weights for implicit feedback and time decay
  private static final double W_VIEW       = 2.0;
  private static final double W_BID        = 8.0;
  private static final double DECAY_LAMBDA = 0.05;

  // Evaluation settings
  private static final int    MIN_HISTORY         = 3;     // Minimum interactions for a user to be included in evaluation
  private static final double DEFAULT_TEST_RATIO  = 0.20;

  // Thresholds to filter out inactive users/items
  private static final int MIN_USER_INTERACTIONS = 3;  
  private static final int MIN_ITEM_INTERACTIONS = 1;  // Ignore items with no activit

  public record EvaluationResult(
      int numUsers, int numItems, int usersEvaluated,
      int numTrain, int numTest,
      double rmse, double mae,
      double precisionAtK, double recallAtK, double ndcgAtK, double mapAtK, double hitRateAtK,
      double coverage, int k, double testRatio, boolean restrictToActive
  ) {}

  // ------------------------------- CORE --------------------------------

  @Transactional(readOnly = true)
  public EvaluationResult evaluate(double testRatioIn, int K, Long seedOpt) {
    return evaluate(testRatioIn, K, seedOpt, /*restrictToActive=*/false);
  }

  @Transactional(readOnly = true)
  public EvaluationResult evaluate(double testRatioIn, int K, Long seedOpt, boolean restrictToActive) {
    final double testRatio = Math.min(0.9, Math.max(0.05, (testRatioIn <= 0 ? DEFAULT_TEST_RATIO : testRatioIn)));

    // Index
    List<UserEntity> allUsers = new ArrayList<>(users.findAll());
    Map<Integer,Integer> uToIdx = new HashMap<>(allUsers.size()*2);
    for (int i=0;i<allUsers.size();i++) uToIdx.put(allUsers.get(i).getId(), i);

    List<AuctionEntity> allAuctions = auctions.findAll();
    Map<Long,Integer> iToIdx = new HashMap<>(allAuctions.size()*2);
    for (int i=0;i<allAuctions.size();i++) iToIdx.put(auctionId(allAuctions.get(i)), i);

    // Gather all user-item interactions with timestamps
    final Instant now = Instant.now();
    List<Ix> ix = new ArrayList<>();

    // Bids
    for (BidEntity b : bids.findAll()) {
      if (b.getBidder()==null || b.getAuction()==null) continue;
      Integer ui = uToIdx.get(b.getBidder().getId());
      Integer ii = iToIdx.get(auctionId(b.getAuction()));
      if (ui==null || ii==null) continue;
      Instant ts = (b.getTime()!=null)
          ? b.getTime().atZone(ZoneId.systemDefault()).toInstant()
          : now;
      long ageDays = Math.max(0, Duration.between(ts, now).toDays());
      double w = W_BID * Math.exp(-DECAY_LAMBDA * ageDays);
      ix.add(new Ix(ui, ii, 1.0, w, ts));
    }

  // Add view interactions, grouped by user and item
    Map<Integer, List<AuctionVisitEntity>> visitsByUser = allUsers.stream()
        .collect(Collectors.toMap(UserEntity::getId, u -> visits.findAllByUserId(u.getId())));

    for (var u : allUsers) {
      Integer ui = uToIdx.get(u.getId());
      List<AuctionVisitEntity> vList = visitsByUser.getOrDefault(u.getId(), List.of());
      if (vList==null || vList.isEmpty()) continue;

      Map<Long, Integer> cnt = new HashMap<>();
      Map<Long, Instant> lastTs = new HashMap<>();
      for (var v : vList) {
        if (v.getAuctionId()==null) continue;
        long aid = v.getAuctionId();
        cnt.merge(aid, 1, Integer::sum);
        Instant ts = (v.getViewedAt()!=null) ? v.getViewedAt() : now;
        lastTs.merge(aid, ts, (a,b)-> a.isAfter(b)?a:b);
      }
      int maxViews = cnt.values().stream().mapToInt(x->x).max().orElse(1);

      for (var e : cnt.entrySet()) {
        Integer ii = iToIdx.get(e.getKey());
        if (ii==null) continue;
        Instant ts = lastTs.getOrDefault(e.getKey(), now);
        long ageDays = Math.max(0, Duration.between(ts, now).toDays());
        double recency = Math.exp(-DECAY_LAMBDA * ageDays);
        double freq = e.getValue() / (double) maxViews; // Frequency normalized to 0..1
        double w = (W_VIEW + W_VIEW*freq) * recency; // Weight combines frequency and recency

        ix.add(new Ix(ui, ii, 1.0, w, ts));
      }
    }

    if (ix.isEmpty()) {
      return new EvaluationResult(
          uToIdx.size(), iToIdx.size(), 0,
          0,0, Double.NaN, Double.NaN,
          0,0,0,0,0, 0, K, testRatio, restrictToActive
      );
    }

    
  // Filter out inactive users and items before splitting
    Map<Integer, Long> userIxCount = ix.stream()
        .collect(Collectors.groupingBy(Ix::u, Collectors.counting()));
    Map<Integer, Long> itemIxCount = ix.stream()
        .collect(Collectors.groupingBy(Ix::i, Collectors.counting()));

    Set<Integer> allowedUsers = userIxCount.entrySet().stream()
        .filter(e -> e.getValue() >= MIN_USER_INTERACTIONS)
        .map(Map.Entry::getKey).collect(Collectors.toSet());
    Set<Integer> allowedItems = itemIxCount.entrySet().stream()
        .filter(e -> e.getValue() >= MIN_ITEM_INTERACTIONS)
        .map(Map.Entry::getKey).collect(Collectors.toSet());

    List<Ix> filtered = ix.stream()
        .filter(a -> allowedUsers.contains(a.u()) && allowedItems.contains(a.i()))
        .toList();
    if (filtered.isEmpty()) {
      return new EvaluationResult(
          uToIdx.size(), iToIdx.size(), 0,
          0,0, Double.NaN, Double.NaN,
          0,0,0,0,0, 0, K, testRatio, restrictToActive
      );
    }

  
  // Split interactions by user, using timestamps for train/test
    Map<Integer, List<Ix>> byUser = filtered.stream().collect(Collectors.groupingBy(Ix::u));
    List<Integer> evalUsers = new ArrayList<>();
    Map<Integer, List<Ix>> trainByUser = new HashMap<>();
    Map<Integer, List<Ix>> testByUser  = new HashMap<>();

    for (var e : byUser.entrySet()) {
      var list = new ArrayList<>(e.getValue());
      list.sort(Comparator.comparing(Ix::ts));
  list.sort(Comparator.comparing(Ix::ts)); // Sort by time
      if (list.size() < MIN_HISTORY) continue;
      int cut = Math.max(1, (int)Math.floor(list.size() * (1.0 - testRatio)));
      trainByUser.put(e.getKey(), list.subList(0, cut));
      testByUser.put (e.getKey(), list.subList(cut, list.size()));
      evalUsers.add(e.getKey());
    }

    if (evalUsers.isEmpty()) {
      return new EvaluationResult(
          uToIdx.size(), iToIdx.size(), 0,
          0,0, Double.NaN, Double.NaN,
          0,0,0,0,0, 0, K, testRatio, restrictToActive
      );
    }

  
  // Prepare training data for MF
    List<Interaction> train = new ArrayList<>();
    for (var list : trainByUser.values())
      for (Ix a : list) train.add(new Interaction(a.u(), a.i(), a.r(), a.w()));

    MatrixFactorization mf = new MatrixFactorization(
        uToIdx.size(), iToIdx.size(), FACTORS, LR, REG, EPOCHS);
    mf.fit(train);

  
  // Build candidate set of items for recommendations
    final Instant nowInst = Instant.now();

    Set<Integer> activeItemIdx = auctions.findAll().stream()
        .filter(a -> a.getStarted()!=null && a.getEnds()!=null)
        .filter(a -> !a.getStarted().isAfter(nowInst) && a.getEnds().isAfter(nowInst))
        .map(a -> iToIdx.get(auctionId(a)))
        .filter(Objects::nonNull)
        .collect(Collectors.toSet());

  // Only score items that passed the activity filter
    Set<Integer> baseCandidates = restrictToActive ? activeItemIdx : new HashSet<>(iToIdx.values());
    Set<Integer> candidateIdx = baseCandidates.stream()
        .filter(allowedItems::contains)
        .collect(Collectors.toSet());


  // Prepare test set for evaluation
    List<Interaction> test = new ArrayList<>();
    for (var list : testByUser.values())
      for (Ix a : list) test.add(new Interaction(a.u(), a.i(), a.r(), a.w()));

    Err err = computeErrorMetrics(mf, test);

  // Compute ranking metrics (precision, recall, etc.)
    RankOut rank = computeRankingMetricsAtK(mf, trainByUser, testByUser, evalUsers, candidateIdx, K);

    double coverage = candidateIdx.isEmpty() ? 0.0
        : rank.recommendedItemIdx.size() / (double) candidateIdx.size();

    int numTrain = train.size();
    int numTest  = test.size();

    return new EvaluationResult(
        uToIdx.size(), iToIdx.size(), evalUsers.size(),
        numTrain, numTest,
        err.rmse, err.mae,
        rank.precision, rank.recall, rank.ndcg, rank.map, rank.hitRate,
        coverage, K, testRatio, restrictToActive
    );
  }

  // ---------------- metrics helpers ----------------
  // Simple container for error metrics
  /**
   * Calculates RMSE and MAE for the test set.
   */
  // Holds ranking metrics and recommended items
  /**
   * Computes ranking metrics at K for all evaluated users.
   */

  private static class Err { final double rmse, mae; Err(double a,double b){rmse=a;mae=b;} }

  private Err computeErrorMetrics(MatrixFactorization mf, List<Interaction> test) {
    if (test.isEmpty()) return new Err(Double.NaN, Double.NaN);
    double se = 0.0, ae = 0.0;
    for (var t : test) {
      double pred = mf.predict(t.userIdx(), t.itemIdx());
      double err = t.rating() - pred;
      se += err * err;
      ae += Math.abs(err);
    }
    return new Err(Math.sqrt(se / test.size()), ae / test.size());
  }

  private record RankOut(double precision, double recall, double ndcg, double map, double hitRate, Set<Integer> recommendedItemIdx) {}

  private RankOut computeRankingMetricsAtK(
      MatrixFactorization mf,
      Map<Integer, List<Ix>> trainByUser,
      Map<Integer, List<Ix>> testByUser,
      List<Integer> evalUsers,
      Set<Integer> candidateIdx,
      int K
  ) {
    double sumPrec = 0, sumRec = 0, sumNdcg = 0, sumAp = 0;
    int usersWithPos = 0, hitsUsers = 0;
    Set<Integer> recommendedItemsAll = new HashSet<>();

    for (Integer uIdx : evalUsers) {
      Set<Integer> gt = testByUser.getOrDefault(uIdx, List.of()).stream().map(Ix::i).collect(Collectors.toSet());
      if (gt.isEmpty()) continue;
      usersWithPos++;

      Set<Integer> seen = trainByUser.getOrDefault(uIdx, List.of()).stream().map(Ix::i).collect(Collectors.toSet());

      record Sc(int i, double s) {}
      List<Sc> scored = new ArrayList<>();
      for (Integer iIdx : candidateIdx) {
        if (seen.contains(iIdx)) continue;
        scored.add(new Sc(iIdx, mf.predict(uIdx, iIdx)));
      }
      if (scored.isEmpty()) continue;

      scored.sort(Comparator.comparingDouble((Sc s) -> s.s).reversed());
      int topK = Math.min(K, scored.size());
      List<Integer> recs = new ArrayList<>(topK);
      for (int j=0; j<topK; j++) {
        int item = scored.get(j).i();
        recs.add(item);
        recommendedItemsAll.add(item);
      }

      int hits = 0; double dcg = 0.0, idcg = 0.0, apSum = 0.0;
      for (int rank=0; rank<recs.size(); rank++) {
        int item = recs.get(rank);
        if (gt.contains(item)) {
          hits++;
          double discount = 1.0 / (Math.log(rank + 2) / Math.log(2));
          dcg += discount;
          apSum += hits / (double)(rank + 1);
        }
      }
      int ideal = Math.min(gt.size(), topK);
      for (int i=0; i<ideal; i++) idcg += 1.0 / (Math.log(i + 2) / Math.log(2));

      double ndcg = (idcg > 0) ? (dcg / idcg) : 0.0;
      double precision = (topK == 0) ? 0.0 : hits / (double) topK;
      double recall    = gt.isEmpty() ? 0.0 : hits / (double) gt.size();
      double ap        = gt.isEmpty() ? 0.0 : (apSum / Math.min(gt.size(), topK));

      sumPrec += precision; sumRec += recall; sumNdcg += ndcg; sumAp += ap;
      if (hits > 0) hitsUsers++;
    }

    int denom = Math.max(1, usersWithPos);
    return new RankOut(
        sumPrec / denom,
        sumRec  / denom,
        sumNdcg / denom,
        sumAp   / denom,
        hitsUsers / (double) denom,
        recommendedItemsAll
    );
  }

  // ----------------------------- CSV/TXT helpers -----------------------------

  // Runs evaluation and writes results to a CSV file
  public Path evaluateAndWriteCsv(double testRatio, int k, Long seedOpt, Path outPath, boolean append, boolean restrictToActive) {
    EvaluationResult r = evaluate(testRatio, k, seedOpt, restrictToActive);
    return writeEvaluationCsv(r, outPath, append);
  }

  // Runs evaluation and writes results to a timestamped CSV file
  public Path evaluateAndWriteCsv(double testRatio, int k, Long seedOpt) {
    String ts = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss").format(LocalDateTime.now());
    Path out = Paths.get("build", "eval", "metrics-" + ts + ".csv");
    return evaluateAndWriteCsv(testRatio, k, seedOpt, out, false, false);
  }

  // Writes evaluation results to a CSV file, with header if needed
  public Path writeEvaluationCsv(EvaluationResult r, Path outPath, boolean append) {
    Objects.requireNonNull(r); Objects.requireNonNull(outPath);
    try {
      if (outPath.getParent() != null) Files.createDirectories(outPath.getParent());

      boolean writeHeader;
      if (append) {
        if (Files.notExists(outPath)) {
          Files.createFile(outPath);
          writeHeader = true;
        } else {
          writeHeader = Files.size(outPath) == 0;
        }
      } else {
        Files.deleteIfExists(outPath);
        Files.createFile(outPath);
        writeHeader = true;
      }

      List<String> lines = new ArrayList<>();
      if (writeHeader) lines.add(csvHeader());
      lines.add(csvRow(r));

      Files.write(outPath,
          String.join(System.lineSeparator(), lines).concat(System.lineSeparator()).getBytes(StandardCharsets.UTF_8),
          StandardOpenOption.APPEND);
      return outPath;
    } catch (Exception e) {
      throw new RuntimeException("Failed to write eval CSV: " + outPath, e);
    }
  }

  // Runs evaluation and writes results to a pretty TXT file
  public Path evaluateAndWritePrettyTxt(double testRatio, int k, Long seedOpt, boolean restrictToActive) {
    EvaluationResult r = evaluate(testRatio, k, seedOpt, restrictToActive);
    String ts = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss").format(LocalDateTime.now());
    Path out = Paths.get("build", "eval", "metrics-" + ts + ".txt");
    return writeEvaluationPrettyTxt(r, out);
  }

  // Writes evaluation results to a TXT file in a readable format
  public Path writeEvaluationPrettyTxt(EvaluationResult r, Path outPath) {
    Objects.requireNonNull(r); Objects.requireNonNull(outPath);
    try {
      if (outPath.getParent() != null) Files.createDirectories(outPath.getParent());

      List<String> lines = new ArrayList<>();
      String title = "Recommender Evaluation";
      String when  = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss").format(LocalDateTime.now());
      lines.add(title + "  (" + when + ")");
      lines.add("");

      LinkedHashMap<String, String> kv = new LinkedHashMap<>();
      kv.put("numUsers",            String.valueOf(r.numUsers()));
      kv.put("numItems",            String.valueOf(r.numItems()));
      kv.put("usersEvaluated",      String.valueOf(r.usersEvaluated()));
      kv.put("numTrain",            String.valueOf(r.numTrain()));
      kv.put("numTest",             String.valueOf(r.numTest()));
      kv.put("rmse",                dec(r.rmse()));
      kv.put("mae",                 dec(r.mae()));
      kv.put("precision@K",         dec(r.precisionAtK()));
      kv.put("recall@K",            dec(r.recallAtK()));
      kv.put("ndcg@K",              dec(r.ndcgAtK()));
      kv.put("map@K",               dec(r.mapAtK()));
      kv.put("hitRate@K",           dec(r.hitRateAtK()));
      kv.put("coverage",            dec(r.coverage()));
      kv.put("k",                   String.valueOf(r.k()));
      kv.put("testRatio",           dec(r.testRatio()));
      kv.put("restrictToActive",    String.valueOf(r.restrictToActive()));

      int w = kv.keySet().stream().mapToInt(String::length).max().orElse(10);
      lines.add(String.format("%-" + w + "s | %s", "Metric", "Value"));
      lines.add("-".repeat(w) + "-+-" + "-".repeat(18));
      for (var e : kv.entrySet()) {
        lines.add(String.format("%-" + w + "s | %s", e.getKey(), e.getValue()));
      }

      Files.writeString(outPath, String.join(System.lineSeparator(), lines) + System.lineSeparator(),
          StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
      return outPath;
    } catch (Exception ex) {
      throw new RuntimeException("Failed to write pretty TXT: " + outPath, ex);
    }
  }

  private static String csvHeader() {
    return String.join(",",
        "numUsers","numItems","usersEvaluated",
        "numTrain","numTest","rmse","mae",
        "precisionAtK","recallAtK","ndcgAtK","mapAtK","hitRateAtK",
        "coverage","k","testRatio","restrictToActive"
    );
  }

  private static String csvRow(EvaluationResult r) {
    return String.join(",",
        String.valueOf(r.numUsers()),
        String.valueOf(r.numItems()),
        String.valueOf(r.usersEvaluated()),
        String.valueOf(r.numTrain()),
        String.valueOf(r.numTest()),
        dec(r.rmse()),
        dec(r.mae()),
        dec(r.precisionAtK()),
        dec(r.recallAtK()),
        dec(r.ndcgAtK()),
        dec(r.mapAtK()),
        dec(r.hitRateAtK()),
        dec(r.coverage()),
        String.valueOf(r.k()),
        dec(r.testRatio()),
        String.valueOf(r.restrictToActive())
    );
  }

  private static String dec(double v) {
    if (Double.isNaN(v)) return "NaN";
    return new java.text.DecimalFormat("0.##########", new DecimalFormatSymbols(java.util.Locale.US)).format(v);
  }

  private static long auctionId(AuctionEntity a) { return ((Number)a.getId()).longValue(); }
}
