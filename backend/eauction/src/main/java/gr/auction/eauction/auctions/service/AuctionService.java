package gr.auction.eauction.auctions.service;

import gr.auction.eauction.bid.BidEntity;
import gr.auction.eauction.bid.BidRepository;
import gr.auction.eauction.bid.dto.BidView;
import gr.auction.eauction.bid.dto.CreateBidRequest;
import gr.auction.eauction.category.CategoryEntity;
import gr.auction.eauction.category.CategoryRepository;
import gr.auction.eauction.category.CategoryGroupingService;
import gr.auction.eauction.auctions.dto.*;
import gr.auction.eauction.auctions.entity.AuctionEntity;
import gr.auction.eauction.auctions.entity.AuctionImageEntity;
import gr.auction.eauction.auctions.repository.AuctionImageRepository;
import gr.auction.eauction.auctions.repository.AuctionRepository;
import gr.auction.eauction.location.LocationEntity;
import gr.auction.eauction.location.LocationRepository;
import gr.auction.eauction.location.dto.LocationDto;
import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.user.UserRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.NoResultException;
import jakarta.persistence.PersistenceContext;
import jakarta.validation.ValidationException;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.ZoneOffset;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

import static org.springframework.http.HttpStatus.*;

@Service
@RequiredArgsConstructor
public class AuctionService {

    private final AuctionRepository auctions;
    private final BidRepository bids;
    private final CategoryRepository categories;
    private final LocationRepository locations;
    private final UserRepository users;

    private final AuctionImageRepository auctionImages;
    private final ImageStorageService imageStorage;
    private final CategoryGroupingService grouping;

    @PersistenceContext
    private EntityManager em;

    // ------------------ helpers ------------------

    private static String blankToNull(String s) { return (s == null || s.isBlank()) ? null : s; }
    private static boolean hasText(String s) { return s != null && !s.trim().isEmpty(); }

    public UserEntity requireCurrentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || auth.getName() == null) {
            throw new ResponseStatusException(UNAUTHORIZED, "not_authenticated");
        }
        return users.findByUsername(auth.getName())
                .orElseThrow(() -> new ResponseStatusException(UNAUTHORIZED, "user_not_found"));
    }

    public boolean isAdmin(UserEntity u) { return u.getRole() == UserEntity.Role.admin; }

    private AuctionEntity requireAuction(Integer id) {
        return auctions.findById(id)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "auction_not_found"));
    }

    /** Find-or-create Location με BigDecimal lat/lon */
    private LocationEntity findOrCreateLocation(LocationDto ld) {
        String country = ld.country() == null ? null : ld.country().trim();
        String city    = ld.city() == null ? null : ld.city().trim();
        String address = ld.address() == null ? null : ld.address().trim();
        BigDecimal lat = ld.latitude();
        BigDecimal lon = ld.longitude();

        if (!hasText(country) || !hasText(city) || !hasText(address)) {
            throw new ValidationException("location_required");
        }

        boolean hasCoords = (lat != null && lon != null);

        try {
            if (!hasCoords) {
                // Match without coordinates (NULL coords)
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
            } else {
                // Match with exact coordinates (BigDecimal)
                return em.createQuery("""
                        SELECT l FROM LocationEntity l
                        WHERE l.country = :country AND l.city = :city AND l.address = :address
                          AND l.latitude = :lat AND l.longitude = :lon
                        """, LocationEntity.class)
                    .setParameter("country", country)
                    .setParameter("city", city)
                    .setParameter("address", address)
                    .setParameter("lat",  lat)
                    .setParameter("lon",  lon)
                    .setMaxResults(1)
                    .getSingleResult();
            }
        } catch (NoResultException ignored) {
            LocationEntity le = new LocationEntity();
            le.setCountry(country);
            le.setCity(city);
            le.setAddress(address);
            le.setLatitude(lat);   // <-- BigDecimal
            le.setLongitude(lon);  // <-- BigDecimal
            locations.save(le);
            return le;
        }
    }

    // ------------------ mapping ------------------

    private AuctionSummaryDto toSummary(AuctionEntity a) {
        List<String> cats = a.getCategories().stream()
                .map(CategoryEntity::getName)
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .sorted()
                .collect(Collectors.toList());

        return new AuctionSummaryDto(
                a.getId(),
                a.getTitle(),
                a.getStarted(),
                a.getEnds(),
                a.getCurrentPrice(),
                a.getBuyPrice(),
                a.getNumberOfBids(),
                cats
        );
    }

    private AuctionDetailView toDetail(AuctionEntity a) {
        var loc = a.getLocation();
        var images = auctionImages.findByAuction_IdOrderByIdAsc(a.getId())
                .stream().map(img -> "/uploads/" + img.getFilename()).toList();

        // loc.getLatitude()/Longitude() is already BigDecimal 
        BigDecimal latOut = (loc != null) ? loc.getLatitude() : null;
        BigDecimal lonOut = (loc != null) ? loc.getLongitude() : null;

        // Winning bidder only if auction is finished and there are bids
        Integer winnerId = null;
        String winnerUsername = null;
        boolean finished = Instant.now().isAfter(a.getEnds());
        if (finished && a.getNumberOfBids() != null && a.getNumberOfBids() > 0) {
            var last = bids.findByAuctionIdOrderByTimeDesc(a.getId())
                    .stream().findFirst().orElse(null);
            if (last != null && last.getBidder() != null) {
                winnerId = last.getBidder().getId();
                winnerUsername = last.getBidder().getUsername();
            }
        }

        return new AuctionDetailView(
                a.getId(), a.getTitle(), a.getDescription(),
                a.getCurrentPrice(), a.getBuyPrice(), a.getFirstBid(), a.getNumberOfBids(),
                a.getStarted(), a.getEnds(),
                loc != null ? loc.getCountry() : null,
                loc != null ? loc.getCity() : null,
                loc != null ? loc.getAddress() : null,
                latOut, lonOut,
                a.getCategories().stream().map(CategoryEntity::getName).toList(),
                a.getSeller().getId(),
                a.getSeller().getUsername(),
                winnerId,
                winnerUsername,
                images
        );
    }

    // ------------------ create / update / delete ------------------

    @Transactional
    public AuctionDetailView create(CreateAuctionRequest req) {
        UserEntity seller = requireCurrentUser();
        if (!(seller.getRole() == UserEntity.Role.seller || isAdmin(seller))) {
            throw new AccessDeniedException("only_seller_or_admin_can_create");
        }

        Instant startInstant = (req.started() != null) ? req.started().toInstant() : Instant.now();
        Instant endInstant   = (req.ends() != null)    ? req.ends().toInstant()   : startInstant.plus(Duration.ofDays(7));

        if (!startInstant.isBefore(endInstant)) throw new ValidationException("started_must_be_before_ends");
        if (req.buyPrice() != null && req.firstBid() != null
                && req.buyPrice().compareTo(req.firstBid()) < 0) {
            throw new ValidationException("buyPrice_must_be_>=_firstBid");
        }

        if (req.location() == null) {
            throw new ValidationException("location_required");
        }
        LocationEntity le = findOrCreateLocation(req.location());

        AuctionEntity a = new AuctionEntity();
        a.setTitle(req.title());
        a.setDescription(req.description());
        a.setFirstBid(req.firstBid());
        a.setBuyPrice(req.buyPrice());
        a.setStarted(startInstant);
        a.setEnds(endInstant);
        a.setSeller(seller);
        a.setCurrentPrice(req.firstBid());
        a.setNumberOfBids(0);
        a.setLocation(le);

        // categories (create-if-missing)
        Set<CategoryEntity> cats = new LinkedHashSet<>();
        if (req.categories() != null) {
            for (String name : req.categories()) {
                if (name == null || name.isBlank()) continue;
                String trimmed = name.trim();
                CategoryEntity c = categories.findByName(trimmed).orElseGet(() -> {
                    CategoryEntity nc = new CategoryEntity();
                    nc.setName(trimmed);
                    return categories.save(nc);
                });
                cats.add(c);
            }
        }
        a.setCategories(cats);

        auctions.save(a);
        return toDetail(a);
    }

    @Transactional
    public AuctionDetailView update(Integer id, UpdateAuctionRequest req) {
        UserEntity me = requireCurrentUser();
        AuctionEntity a = requireAuction(id);

        if (!(isAdmin(me) || (a.getSeller()!=null && Objects.equals(a.getSeller().getId(), me.getId())))) {
            throw new AccessDeniedException("not_owner_or_admin");
        }

        boolean canMutate = Instant.now().isBefore(a.getStarted()) || a.getNumberOfBids() == 0;
        if (!canMutate) throw new ResponseStatusException(FORBIDDEN, "cannot_edit_after_start_or_after_first_bid");

        if (req.title() != null) a.setTitle(req.title());
        if (req.description() != null) a.setDescription(req.description());
        if (req.firstBid() != null) a.setFirstBid(req.firstBid());
        if (req.buyPrice() != null) a.setBuyPrice(req.buyPrice());

        if (req.started() != null) a.setStarted(req.started().toInstant());
        if (req.ends() != null) a.setEnds(req.ends().toInstant());

        if (req.categories() != null) {
            Set<CategoryEntity> newCats = req.categories().stream()
                    .filter(Objects::nonNull).map(String::trim).filter(s -> !s.isBlank())
                    .map(name -> categories.findByName(name).orElseGet(() -> {
                        CategoryEntity nc = new CategoryEntity(); nc.setName(name);
                        return categories.save(nc);
                    }))
                    .collect(Collectors.toCollection(LinkedHashSet::new));
            a.setCategories(newCats);
        }

        if (req.location() != null) {
            LocationEntity le = findOrCreateLocation(req.location());
            a.setLocation(le);
        }

        if (!a.getStarted().isBefore(a.getEnds())) throw new ValidationException("started_must_be_before_ends");
        if (a.getBuyPrice()!=null && a.getBuyPrice().compareTo(a.getFirstBid()) < 0)
            throw new ValidationException("buyPrice_must_be_>=_first_bid");

        return toDetail(a);
    }

    @Transactional
    public void delete(Integer id) {
        UserEntity me = requireCurrentUser();
        AuctionEntity a = requireAuction(id);

        if (!(isAdmin(me) || (a.getSeller() != null && Objects.equals(a.getSeller().getId(), me.getId())))) {
            throw new AccessDeniedException("not_owner_or_admin");
        }

        boolean canMutate = Instant.now().isBefore(a.getStarted()) || a.getNumberOfBids() == 0;
        if (!canMutate) throw new ResponseStatusException(FORBIDDEN, "cannot_delete_after_start_or_after_first_bid");

        var imgs = new ArrayList<>(auctionImages.findByAuction_IdOrderByIdAsc(a.getId()));
        for (AuctionImageEntity img : imgs) {
            try { imageStorage.delete(img.getFilename()); } catch (Exception ignored) {}
        }
        auctionImages.deleteAll(imgs);

        auctions.delete(a);
    }

    // ------------------ browse / search / won ------------------

    @Transactional(readOnly = true)
    public Page<AuctionSummaryDto> listActive(Pageable pageable) {
        Instant now = Instant.now();
        return auctions.findActive(now, pageable).map(this::toSummary);
    }

    @Transactional(readOnly = true)
    public Page<AuctionSummaryDto> listUpcoming(Pageable pageable) {
        return auctions.findUpcoming(Instant.now(), pageable).map(this::toSummary);
    }

    @Transactional(readOnly = true)
    public Page<AuctionSummaryDto> endingSoon(Duration window, Pageable pageable) {
        Instant now = Instant.now();
        return auctions.findActiveEndingBetween(now, now.plus(window), pageable)
                .map(this::toSummary);
    }

    @Transactional(readOnly = true)
    public Page<AuctionSummaryDto> listMine(Pageable pageable) {
        UserEntity me = requireCurrentUser();
        return auctions.findBySellerId(me.getId(), pageable).map(this::toSummary);
    }

    @Transactional(readOnly = true)
    public AuctionDetailView get(Integer id) {
        return toDetail(requireAuction(id));
    }

    @Transactional(readOnly = true)
    public Page<AuctionSummaryDto> search(
    String status,
    String q,
    String category,
    String top,
    BigDecimal minPrice,
    BigDecimal maxPrice,
    String country,
    String city,
    boolean buyNowOnly,
    Pageable pageable
    ) {
    Instant now = Instant.now();
    String statusParam = blankToNull(status);
    String qParam = blankToNull(q);
    String categoryParam = blankToNull(category);
    String countryParam = blankToNull(country);
    String cityParam = blankToNull(city);

    if (blankToNull(top) != null) {
        List<String> names = grouping.childrenOfLabel(top);
        boolean catFilterDisabled = (names == null || names.isEmpty());
        List<String> namesParam = (names == null) ? List.of() : names;

        return auctions.searchInCategories(
            statusParam, qParam, namesParam, catFilterDisabled,
            minPrice, maxPrice, countryParam, cityParam,
            buyNowOnly, now, pageable
        ).map(this::toSummary);
    }

    return auctions.search(
        statusParam, qParam, categoryParam,
        minPrice, maxPrice, countryParam, cityParam,
        buyNowOnly, now, pageable
    ).map(this::toSummary);
}



    @Transactional(readOnly = true)
    public Page<AuctionSummaryDto> listWon(Pageable pageable) {
        UserEntity me = requireCurrentUser();
        Page<AuctionEntity> page = auctions.findWonByUser(me.getId(), Instant.now(), pageable);
        return new PageImpl<>(
                page.getContent().stream().map(this::toSummary).toList(),
                pageable,
                page.getTotalElements()
        );
    }

    // ------------------ bids ------------------

    @Transactional(readOnly = true)
    public List<BidView> listBids(Integer auctionId) {
        UserEntity me = requireCurrentUser();
        AuctionEntity a = requireAuction(auctionId);
        if (!(isAdmin(me) || (a.getSeller()!=null && Objects.equals(a.getSeller().getId(), me.getId())))) {
            throw new AccessDeniedException("not_owner_or_admin");
        }
        return bids.findByAuctionIdOrderByTimeDesc(auctionId).stream()
                .map(b -> new BidView(
                        b.getBidder() != null ? b.getBidder().getUsername() : null,
                        0,
                        null,
                        null,
                        b.getAmount(),
                        b.getTime().atOffset(ZoneOffset.UTC)
                ))
                .toList();
    }

    @Transactional
    public BidView placeBid(Integer auctionId, CreateBidRequest req) {
        UserEntity me = requireCurrentUser();
        if (!(me.getRole() == UserEntity.Role.bidder || isAdmin(me))) {
            throw new AccessDeniedException("only_bidder_or_admin");
        }

        AuctionEntity a = requireAuction(auctionId);
        Instant now = Instant.now();

        if (now.isBefore(a.getStarted()) || !now.isBefore(a.getEnds())) {
            throw new ResponseStatusException(BAD_REQUEST, "auction_not_active");
        }

        if (a.getSeller() != null && Objects.equals(a.getSeller().getId(), me.getId())) {
            throw new ResponseStatusException(FORBIDDEN, "cannot_bid_on_own_auction");
        }

        var min = (a.getNumberOfBids() == 0 ? a.getFirstBid() : a.getCurrentPrice());
        if (req.amount().compareTo(min) <= 0) {
            throw new ResponseStatusException(BAD_REQUEST, "bid_too_low");
        }

        BidEntity b = new BidEntity();
        b.setAuction(a);
        b.setBidder(me);
        b.setAmount(req.amount());
        b.setTime(java.time.LocalDateTime.now());
        bids.save(b);

        if (a.getBuyPrice() != null && req.amount().compareTo(a.getBuyPrice()) >= 0) {
            b.setAmount(a.getBuyPrice());
            a.setCurrentPrice(a.getBuyPrice());
            a.setNumberOfBids(a.getNumberOfBids() + 1);
            a.setEnds(Instant.now());
        } else {
            a.setNumberOfBids(a.getNumberOfBids() + 1);
            a.setCurrentPrice(req.amount());
        }

        auctions.save(a);

        return new BidView(
                me.getUsername(),
                0,
                null, null,
                b.getAmount(),
                b.getTime().atOffset(ZoneOffset.UTC)
        );
    }

    @Transactional
    public BidView buyNow(Integer auctionId) {
        UserEntity me = requireCurrentUser();
        AuctionEntity a = requireAuction(auctionId);
        Instant now = Instant.now();

        if (a.getBuyPrice() == null) {
            throw new ResponseStatusException(BAD_REQUEST, "no_buy_now_price");
        }
        if (now.isBefore(a.getStarted()) || !now.isBefore(a.getEnds())) {
            throw new ResponseStatusException(BAD_REQUEST, "auction_not_active");
        }
        if (a.getSeller() != null && Objects.equals(a.getSeller().getId(), me.getId())) {
            throw new ResponseStatusException(FORBIDDEN, "cannot_buy_own_auction");
        }

        BidEntity b = new BidEntity();
        b.setAuction(a);
        b.setBidder(me);
        b.setAmount(a.getBuyPrice());
        b.setTime(java.time.LocalDateTime.now());
        bids.save(b);

        a.setNumberOfBids(a.getNumberOfBids() + 1);
        a.setCurrentPrice(a.getBuyPrice());
        a.setEnds(now);
        auctions.save(a);

        return new BidView(
            me.getUsername(),
            0,
            null, null,
            b.getAmount(),
            b.getTime().atOffset(ZoneOffset.UTC)
        );
    }

    @Transactional
    public void deleteImage(Integer auctionId, String rawFilename) {
        UserEntity me = requireCurrentUser();
        AuctionEntity a = requireAuction(auctionId);

        boolean isOwner = (a.getSeller()!=null && Objects.equals(a.getSeller().getId(), me.getId()));
        if (!(isOwner || isAdmin(me))) {
            throw new AccessDeniedException("not_owner_or_admin");
        }

        String filename = rawFilename;
        if (filename == null || filename.isBlank()) {
            throw new ResponseStatusException(BAD_REQUEST, "missing_filename");
        }
        if (filename.contains("/")) {
            filename = filename.substring(filename.lastIndexOf('/') + 1);
        }
        filename = java.net.URLDecoder.decode(filename, java.nio.charset.StandardCharsets.UTF_8);

        AuctionImageEntity img = auctionImages
                .findByAuction_IdAndFilename(auctionId, filename)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "image_not_found"));

        try { imageStorage.delete(img.getFilename()); } catch (Exception ignored) {}

        auctionImages.delete(img);
    }
}
