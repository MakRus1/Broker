#include <domain/dictionaries.hpp>
#include <userver/utest/utest.hpp>

UTEST(ShipmentDictionary, KnownCodesAndRoundTrip) {
    using namespace logistics::domain;
    for (const auto code : {"incoterms", "carriage_terms", "loading", "route_type"})
        EXPECT_EQ(DictionaryCode(ParseDictionary(code)), code);
}

UTEST(ShipmentDictionary, UnknownCodeIsNotSilentlyIgnored) {
    EXPECT_THROW(logistics::domain::ParseDictionary("unknown_dictionary"), std::runtime_error);
}
