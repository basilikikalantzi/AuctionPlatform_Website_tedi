package gr.auction.eauction.auctions.controller;

import gr.auction.eauction.auctions.dto.AuctionDetailView;
import gr.auction.eauction.auctions.dto.AuctionSummaryDto;
import gr.auction.eauction.auctions.dto.CreateAuctionRequest;
import gr.auction.eauction.auctions.dto.UpdateAuctionRequest;
import gr.auction.eauction.auctions.service.AuctionService;
import gr.auction.eauction.bid.dto.BidView;
import gr.auction.eauction.bid.dto.CreateBidRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;

@RestController
@RequestMapping("/api/auctions")
@RequiredArgsConstructor
public class AuctionController {

    private final AuctionService svc;

    /** 7.1 Create (seller/admin) */
    @PostMapping
    @PreAuthorize("hasAnyRole('SELLER','ADMIN')")
    public AuctionDetailView create(@Valid @RequestBody CreateAuctionRequest req) {
        return svc.create(req);
    }

    /** 7.2 Active/Upcoming (Pageable: ?page=&size=) */
    @GetMapping("/active")
    public Page<AuctionSummaryDto> active(Pageable pageable) {
        return svc.listActive(pageable);
    }

    @GetMapping("/upcoming")
    public Page<AuctionSummaryDto> upcoming(Pageable pageable) {
        return svc.listUpcoming(pageable);
    }

    // Manage → mine
    @GetMapping("/mine")
    @PreAuthorize("hasAnyRole('SELLER','ADMIN')")
    public Page<AuctionSummaryDto> mine(Pageable pageable) {
        return svc.listMine(pageable);
    }

    /** 7.3 Edit/Delete */
    @PatchMapping("/{id}")
    @PreAuthorize("hasAnyRole('SELLER','ADMIN')")
    public AuctionDetailView update(@PathVariable Integer id,
                                    @Valid @RequestBody UpdateAuctionRequest req) {
        return svc.update(id, req);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('SELLER','ADMIN')")
    public void delete(@PathVariable Integer id) {
        svc.delete(id);
    }

    /** Detail */
    @GetMapping("/{id}")
    public AuctionDetailView getOne(@PathVariable Integer id) {
        return svc.get(id);
    }

    // Delete image (does not change service implementation)
    @DeleteMapping("/{id}/images/{filename:.+}")
    @PreAuthorize("hasRole('SELLER') or hasRole('ADMIN')")
    public ResponseEntity<Void> deleteImage(@PathVariable Integer id,
                                            @PathVariable String filename) {
        svc.deleteImage(id, filename);
        return ResponseEntity.noContent().build();
    }

    // Search(either category or top) + optional filters
    @GetMapping("/search")
    public Page<AuctionSummaryDto> search(
            @RequestParam(required = false) String status,     // "active" | "upcoming" | null
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String category,   // subcategory
            @RequestParam(required = false) String top,        // basic categories
            @RequestParam(required = false) BigDecimal minPrice,
            @RequestParam(required = false) BigDecimal maxPrice,
            @RequestParam(required = false) String country,
            @RequestParam(required = false) String city,
            @RequestParam(required = false, defaultValue = "false") boolean buyNowOnly,
            Pageable pageable
    ) {
        return svc.search(status, q, category, top, minPrice, maxPrice, country, city, buyNowOnly, pageable);
    }

    /** -------- Bids -------- */
    @GetMapping("/{id}/bids")
    @PreAuthorize("hasAnyRole('SELLER','ADMIN')")
    public List<BidView> bids(@PathVariable Integer id) {
        return svc.listBids(id);
    }

    @PostMapping("/{id}/bids")
    @PreAuthorize("hasAnyRole('BIDDER','ADMIN')")
    public BidView placeBid(@PathVariable Integer id,
                            @Valid @RequestBody CreateBidRequest req) {
        // Return the BidView (as  expected for frontend)
        return svc.placeBid(id, req);
    }

    @GetMapping("/won")
    @PreAuthorize("hasAnyRole('BIDDER','ADMIN')")
    public Page<AuctionSummaryDto> won(Pageable pageable) {
    return svc.listWon(pageable);
    }

    @PostMapping("/{id}/buy-now")
    @PreAuthorize("hasAnyRole('BIDDER','ADMIN')")
    public BidView buyNow(@PathVariable Integer id) {
        return svc.buyNow(id);
    }
}

