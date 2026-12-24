// muon - packaged iOS native plugin invocation.
#pragma once
#import <Foundation/Foundation.h>

@interface MuonNativePlugins : NSObject
- (instancetype)initWithEntries:(NSArray*)entries;
- (void)invoke:(NSDictionary*)call completion:(void (^)(id, NSString*))reply;
- (void)releasePage;
@end
