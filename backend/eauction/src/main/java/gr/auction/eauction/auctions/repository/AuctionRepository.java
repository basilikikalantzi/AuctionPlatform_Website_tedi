package gr.auction.eauction.auctions.repository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.lang.NonNull;

import gr.auction.eauction.auctions.entity.AuctionEntity;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface AuctionRepository extends JpaRepository<AuctionEntity, Integer> {

    // -------- SELLER LISTS --------
    @EntityGraph(attributePaths = {"categories"})
    Page<AuctionEntity> findBySellerIdOrderByStartedDesc(Integer sellerId, Pageable pageable);

    @EntityGraph(attributePaths = {"categories"})
    Page<AuctionEntity> findBySellerId(Integer sellerId, Pageable pageable);

    boolean existsByIdAndSellerId(Integer id, Integer sellerId);

    // -------- BROWSE: ACTIVE / UPCOMING --------
    @Query("""
      select a from AuctionEntity a
      where a.started <= :now and a.ends > :now
      order by a.ends asc
    """)
    Page<AuctionEntity> findActive(@Param("now") Instant now, Pageable pageable);

    @EntityGraph(attributePaths = {"categories"})
    @Query("""
      select a from AuctionEntity a
      where a.started > :now and a.ends > :now
      order by a.started asc
    """)
    Page<AuctionEntity> findUpcoming(@Param("now") Instant now, Pageable pageable);

    // Ending soon helpers (e.g. for home/browse)
    @Query("""
      select a from AuctionEntity a
      where a.started <= :now and a.ends between :now and :until
      order by a.ends asc
    """)
    Page<AuctionEntity> findActiveEndingBetween(@Param("now") Instant now,
                                                @Param("until") Instant until,
                                                Pageable pageable);

    //Search(with: now instead of CURRENT_TIMESTAMP)
  @EntityGraph(attributePaths = {"categories"})
  @Query(
    value = """
      select distinct a
      from AuctionEntity a
      left join a.categories c
      left join a.location l
      where
        ( :status is null
          or ( :status = 'active'   and a.started <= :now and a.ends > :now )
          or ( :status = 'upcoming' and a.started >  :now and a.ends > :now )
        )
        and (
          :q is null
          or a.title like concat('%', :q, '%')
          or cast(a.description as string) like concat('%', :q, '%')
        )
        and ( :category is null or lower(c.name) = lower(:category) )
        and ( :minPrice is null or a.currentPrice >= :minPrice )
        and ( :maxPrice is null or a.currentPrice <= :maxPrice )
        and ( :country is null or (l is not null and lower(l.country) like lower(concat('%', :country, '%'))) )
        and ( :city    is null or (l is not null and lower(l.city)    like lower(concat('%', :city,    '%'))) )
        and ( :buyNowOnly = false or a.buyPrice is not null )
      order by a.ends asc
    """,
    countQuery = """
      select count(distinct a.id)
      from AuctionEntity a
      left join a.categories c
      left join a.location l
      where
        ( :status is null
          or ( :status = 'active'   and a.started <= :now and a.ends > :now )
          or ( :status = 'upcoming' and a.started >  :now and a.ends > :now )
        )
        and (
          :q is null
          or a.title like concat('%', :q, '%')
          or cast(a.description as string) like concat('%', :q, '%')
        )
        and ( :category is null or lower(c.name) = lower(:category) )
        and ( :minPrice is null or a.currentPrice >= :minPrice )
        and ( :maxPrice is null or a.currentPrice <= :maxPrice )
        and ( :country is null or (l is not null and lower(l.country) like lower(concat('%', :country, '%'))) )
        and ( :city    is null or (l is not null and lower(l.city)    like lower(concat('%', :city,    '%'))) )
        and ( :buyNowOnly = false or a.buyPrice is not null )
    """
  )
  Page<AuctionEntity> search(
      @Param("status")     String status,
      @Param("q")          String q,
      @Param("category")   String category,
      @Param("minPrice")   BigDecimal minPrice,
      @Param("maxPrice")   BigDecimal maxPrice,
      @Param("country")    String country,
      @Param("city")       String city,
      @Param("buyNowOnly") boolean buyNowOnly,
      @Param("now")        Instant now,
      Pageable pageable
  );

  // Search in multiple categories (for "top" basic categories)
  @EntityGraph(attributePaths = {"categories"})
  @Query(
    value = """
      select distinct a
      from AuctionEntity a
      left join a.categories c
      left join a.location l
      where
        ( :status is null
          or ( :status = 'active'   and a.started <= :now and a.ends > :now )
          or ( :status = 'upcoming' and a.started >  :now and a.ends > :now )
        )
        and (
          :q is null
          or a.title like concat('%', :q, '%')
          or cast(a.description as string) like concat('%', :q, '%')
        )
        and ( :catFilterDisabled = true or c.name in :catNames )
        and ( :minPrice is null or a.currentPrice >= :minPrice )
        and ( :maxPrice is null or a.currentPrice <= :maxPrice )
        and ( :country is null or (l is not null and lower(l.country) like lower(concat('%', :country, '%'))) )
        and ( :city    is null or (l is not null and lower(l.city)    like lower(concat('%', :city,    '%'))) )
        and ( :buyNowOnly = false or a.buyPrice is not null )
      order by a.ends asc
    """,
    countQuery = """
      select count(distinct a.id)
      from AuctionEntity a
      left join a.categories c
      left join a.location l
      where
        ( :status is null
          or ( :status = 'active'   and a.started <= :now and a.ends > :now )
          or ( :status = 'upcoming' and a.started >  :now and a.ends > :now )
        )
        and (
          :q is null
          or a.title like concat('%', :q, '%')
          or cast(a.description as string) like concat('%', :q, '%')
        )
        and ( :catFilterDisabled = true or c.name in :catNames )
        and ( :minPrice is null or a.currentPrice >= :minPrice )
        and ( :maxPrice is null or a.currentPrice <= :maxPrice )
        and ( :country is null or (l is not null and lower(l.country) like lower(concat('%', :country, '%'))) )
        and ( :city    is null or (l is not null and lower(l.city)    like lower(concat('%', :city,    '%'))) )
        and ( :buyNowOnly = false or a.buyPrice is not null )
    """
  )
  Page<AuctionEntity> searchInCategories(
      @Param("status")           String status,
      @Param("q")                String q,
      @Param("catNames")         List<String> catNames,
      @Param("catFilterDisabled") boolean catFilterDisabled,
      @Param("minPrice")         BigDecimal minPrice,
      @Param("maxPrice")         BigDecimal maxPrice,
      @Param("country")          String country,
      @Param("city")             String city,
      @Param("buyNowOnly")       boolean buyNowOnly,
      @Param("now")              Instant now,
      Pageable pageable
  );

    // -------- ENTITY LOADING --------
    // Fetch location/categories/seller together.
    @EntityGraph(attributePaths = {"location", "categories", "seller"})
    @NonNull
    Optional<AuctionEntity> findById(@NonNull Integer id);

    // -------- WON BY USER --------
    @Query("""
      select a from AuctionEntity a
      where a.ends < :now
        and exists (
          select 1 from BidEntity b
          where b.auction = a
            and b.bidder.id = :userId
            and b.amount = (
              select max(b2.amount) from BidEntity b2 where b2.auction = a
            )
        )
      order by a.ends desc
    """)
    Page<AuctionEntity> findWonByUser(@Param("userId") Integer userId,
                                      @Param("now") Instant now,
                                      Pageable pageable);

  @Query("select a from AuctionEntity a where a.started <= CURRENT_TIMESTAMP and a.ends > CURRENT_TIMESTAMP")
  List<AuctionEntity> findAllActive();

  @Query("""
  select distinct a
  from AuctionEntity a
  left join fetch a.categories c
  where a.started <= CURRENT_TIMESTAMP and a.ends > CURRENT_TIMESTAMP
  """)
  List<AuctionEntity> findAllActiveWithCategories();



  }
